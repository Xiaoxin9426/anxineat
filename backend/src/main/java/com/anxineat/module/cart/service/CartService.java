package com.anxineat.module.cart.service;

import com.anxineat.common.BizException;
import com.anxineat.common.ResultCode;
import com.anxineat.dto.OrderDTO;
import com.anxineat.module.cart.entity.CartItem;
import com.anxineat.module.cart.mapper.CartItemMapper;
import com.anxineat.module.product.entity.Combo;
import com.anxineat.module.product.entity.Product;
import com.anxineat.module.product.entity.ProductSku;
import com.anxineat.module.product.entity.StoreCombo;
import com.anxineat.module.product.mapper.ComboMapper;
import com.anxineat.module.product.mapper.ProductMapper;
import com.anxineat.module.product.mapper.ProductSkuMapper;
import com.anxineat.module.product.mapper.StoreComboMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.anxineat.module.product.service.ComboService;
import com.anxineat.module.product.service.ProductService;
import com.anxineat.module.store.entity.StoreProduct;
import com.anxineat.module.store.mapper.StoreProductMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 购物车服务。
 *
 * <p>相对原需求文档的两处偏离：
 * <ol>
 *   <li>购物车落库而非存 Redis —— Redis 重启即丢，且单机演示环境不依赖 Redis 也能跑通。
 *       按 user_id + store_id 隔离，item_key 唯一键保证同规格合并。</li>
 *   <li>每次读取时重新校验可售性 —— 商品可能在加购后被下架或售罄，
 *       若只在加购时校验，用户会带着已售罄的商品走到支付环节才报错。</li>
 * </ol>
 */
@Service
@RequiredArgsConstructor
public class CartService {

    /** 单个条目数量上限 */
    private static final int MAX_QUANTITY = 99;

    private final CartItemMapper cartItemMapper;
    private final ProductMapper productMapper;
    private final ProductSkuMapper skuMapper;
    private final StoreProductMapper storeProductMapper;
    private final ProductService productService;
    private final ComboService comboService;
    private final ComboMapper comboMapper;
    private final StoreComboMapper storeComboMapper;
    private final ObjectMapper objectMapper;

    /** 加购请求；comboId 非空表示加购套餐（此时 productId/skuId 忽略） */
    public record AddRequest(Long productId, Long skuId, Integer quantity,
                             List<Long> specOptionIds,
                             List<ProductService.ToppingRequest> toppings,
                             Long comboId) {
    }

    @Transactional
    public OrderDTO.CartVO add(Long userId, Long storeId, AddRequest req) {
        int qty = req.quantity() == null || req.quantity() <= 0 ? 1 : req.quantity();

        CartItem entity = new CartItem();
        entity.setUserId(userId);
        entity.setStoreId(storeId);
        entity.setQuantity(qty);

        if (req.comboId() != null) {
            // 套餐条目：服务端解析校验并取套餐单价，product/sku 占位为 0
            ComboService.ResolvedCombo rc = comboService.resolve(storeId, req.comboId(), qty);
            entity.setComboId(req.comboId());
            entity.setProductId(0L);
            entity.setSkuId(0L);
            entity.setItemKey("COMBO:" + req.comboId());
            entity.setSpecSnapshot("[]");
            entity.setToppingSnapshot("[]");
            entity.setUnitPrice(rc.unitPrice());
        } else {
            // 普通商品：服务端重算价格，加购时即落库单价，避免取值时商品已改价造成金额漂移
            List<ProductService.ItemRequest> one = List.of(buildItemRequest(req, qty));
            List<ProductService.ResolvedItem> resolved = productService.resolveItems(storeId, one);
            ProductService.ResolvedItem item = resolved.get(0);

            String itemKey = productService.buildItemKey(
                    req.productId(), req.skuId(), req.specOptionIds(), req.toppings());
            entity.setProductId(req.productId());
            entity.setSkuId(req.skuId());
            entity.setItemKey(itemKey);
            entity.setSpecSnapshot(item.getSpecSnapshot());
            entity.setToppingSnapshot(item.getToppingSnapshot());
            entity.setUnitPrice(item.getUnitPrice());
        }
        cartItemMapper.upsert(entity);

        // 累加后若超过上限则收敛
        CartItem saved = cartItemMapper.selectByKey(userId, storeId, entity.getItemKey());
        if (saved != null && saved.getQuantity() > MAX_QUANTITY) {
            saved.setQuantity(MAX_QUANTITY);
            cartItemMapper.updateById(saved);
        }
        return getCart(userId, storeId);
    }

    private ProductService.ItemRequest buildItemRequest(AddRequest req, int qty) {
        ProductService.ItemRequest ir = new ProductService.ItemRequest();
        ir.setProductId(req.productId());
        ir.setSkuId(req.skuId());
        ir.setQuantity(qty);
        ir.setSpecOptionIds(req.specOptionIds());
        ir.setToppings(req.toppings() == null ? List.of() : req.toppings());
        return ir;
    }

    @Transactional
    public OrderDTO.CartVO updateQuantity(Long userId, Long itemId, int quantity) {
        CartItem item = getOwnedItem(userId, itemId);
        if (quantity <= 0) {
            cartItemMapper.deleteById(itemId);
        } else {
            item.setQuantity(Math.min(quantity, MAX_QUANTITY));
            cartItemMapper.updateById(item);
        }
        return getCart(userId, item.getStoreId());
    }

    @Transactional
    public OrderDTO.CartVO remove(Long userId, Long itemId) {
        CartItem item = getOwnedItem(userId, itemId);
        cartItemMapper.deleteById(itemId);
        return getCart(userId, item.getStoreId());
    }

    @Transactional
    public void clear(Long userId, Long storeId) {
        cartItemMapper.clearByStore(userId, storeId);
    }

    /**
     * 切换门店时清空原门店购物车。
     * 需求文档验收标准：切换门店时给出明确提示，确认后清空原门店购物车。
     */
    @Transactional
    public void clearOnStoreSwitch(Long userId, Long newStoreId) {
        cartItemMapper.clearByStore(userId, newStoreId);
    }

    /**
     * 查询购物车并重新校验每个条目的可售性。
     */
    public OrderDTO.CartVO getCart(Long userId, Long storeId) {
        List<CartItem> items = cartItemMapper.selectByUserAndStore(userId, storeId);

        OrderDTO.CartVO vo = new OrderDTO.CartVO();
        vo.setStoreId(storeId);
        if (items.isEmpty()) {
            vo.setItems(List.of());
            vo.setTotalQuantity(0);
            vo.setTotalAmount(0L);
            return vo;
        }

        List<Long> productIds = items.stream().map(CartItem::getProductId).distinct().toList();
        Map<Long, Product> productMap = productMapper.selectBatchIds(productIds).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));

        List<Long> skuIds = items.stream().map(CartItem::getSkuId).distinct().toList();
        Map<Long, ProductSku> skuMap = skuMapper.selectBatchIds(skuIds).stream()
                .collect(Collectors.toMap(ProductSku::getId, Function.identity()));

        Map<Long, StoreProduct> spMap = storeProductMapper.selectByStore(storeId).stream()
                .collect(Collectors.toMap(StoreProduct::getProductId, Function.identity(), (a, b) -> a));

        // 套餐条目批量取套餐信息
        List<Long> comboIds = items.stream().map(CartItem::getComboId).filter(Objects::nonNull).distinct().toList();
        Map<Long, Combo> comboMap = comboIds.isEmpty() ? Map.of()
                : comboMapper.selectBatchIds(comboIds).stream()
                        .collect(Collectors.toMap(Combo::getId, Function.identity()));
        Map<Long, StoreCombo> storeComboMap = comboIds.isEmpty() ? Map.of()
                : storeComboMapper.selectByStore(storeId).stream()
                        .filter(sc -> comboIds.contains(sc.getComboId()))
                        .collect(Collectors.toMap(StoreCombo::getComboId, Function.identity(), (a, b) -> a));

        List<OrderDTO.CartItemVO> vos = new ArrayList<>();
        long totalAmount = 0L;
        int totalQuantity = 0;

        for (CartItem ci : items) {
            OrderDTO.CartItemVO ivo = new OrderDTO.CartItemVO();
            ivo.setId(ci.getId());
            ivo.setProductId(ci.getProductId());
            ivo.setSkuId(ci.getSkuId());
            ivo.setComboId(ci.getComboId());
            ivo.setQuantity(ci.getQuantity());
            ivo.setSpecSnapshot(ci.getSpecSnapshot());
            ivo.setToppingSnapshot(ci.getToppingSnapshot());
            ivo.setMaxQuantity(MAX_QUANTITY);

            // 用「当前」价格重算，后台改价后购物车即时生效；并与加购时快照对比标记变化
            long currentUnit;
            Availability a;
            if (ci.getComboId() != null) {
                Combo c = comboMap.get(ci.getComboId());
                StoreCombo sc = storeComboMap.get(ci.getComboId());
                long diff = sc == null || sc.getPriceDiff() == null ? 0L : sc.getPriceDiff();
                currentUnit = c == null ? ci.getUnitPrice() : (c.getComboPrice() + diff);
                ivo.setProductName(c == null ? "套餐已下架" : c.getName());
                ivo.setProductImage(c == null ? null : c.getImage());
                ivo.setSkuName("套餐");
                ivo.setBasePrice(currentUnit);
                a = checkCombo(storeId, ci);
            } else {
                Product p = productMap.get(ci.getProductId());
                ProductSku sku = skuMap.get(ci.getSkuId());
                StoreProduct sp = spMap.get(ci.getProductId());
                long base = sku == null ? ci.getUnitPrice()
                        : sku.getPrice() + (sp == null || sp.getPriceDiff() == null ? 0L : sp.getPriceDiff());
                currentUnit = base + specExtraOf(ci.getSpecSnapshot()) + toppingAmountOf(ci.getToppingSnapshot());

                ivo.setProductName(p == null ? "商品已删除" : p.getName());
                ivo.setProductImage(p == null ? null : p.getImage());
                ivo.setSkuName(sku == null ? "" : sku.getCupSize());
                ivo.setBasePrice(sku == null ? ci.getUnitPrice() : sku.getPrice());
                a = check(ci, p, sku, sp);
            }
            ivo.setUnitPrice(currentUnit);
            ivo.setTotalPrice(currentUnit * ci.getQuantity());
            ivo.setPriceChanged(currentUnit != ci.getUnitPrice());
            ivo.setAvailable(a.available);
            ivo.setUnavailableReason(a.reason);

            vos.add(ivo);
            // 不可用条目不计入合计，避免用户为售罄商品付费
            if (a.available) {
                totalAmount += ivo.getTotalPrice();
                totalQuantity += ci.getQuantity();
            }
        }

        vo.setItems(vos);
        vo.setTotalQuantity(totalQuantity);
        vo.setTotalAmount(totalAmount);
        return vo;
    }

    /**
     * 返回当前门店购物车中「可售」的条目，供下单使用。
     */
    public List<CartItem> availableItems(Long userId, Long storeId) {
        List<CartItem> items = cartItemMapper.selectByUserAndStore(userId, storeId);
        if (items.isEmpty()) {
            return List.of();
        }
        List<CartItem> normalItems = items.stream().filter(ci -> ci.getComboId() == null).toList();
        List<CartItem> comboItems = items.stream().filter(ci -> ci.getComboId() != null).toList();

        List<CartItem> result = new ArrayList<>();
        if (!normalItems.isEmpty()) {
            Map<Long, Product> productMap = productMapper.selectBatchIds(
                            normalItems.stream().map(CartItem::getProductId).distinct().toList())
                    .stream().collect(Collectors.toMap(Product::getId, Function.identity()));
            Map<Long, ProductSku> skuMap = skuMapper.selectBatchIds(
                            normalItems.stream().map(CartItem::getSkuId).distinct().toList())
                    .stream().collect(Collectors.toMap(ProductSku::getId, Function.identity()));
            Map<Long, StoreProduct> spMap = storeProductMapper.selectByStore(storeId).stream()
                    .collect(Collectors.toMap(StoreProduct::getProductId, Function.identity(), (a, b) -> a));
            normalItems.stream()
                    .filter(ci -> check(ci, productMap.get(ci.getProductId()),
                            skuMap.get(ci.getSkuId()), spMap.get(ci.getProductId())).available)
                    .forEach(result::add);
        }
        for (CartItem ci : comboItems) {
            if (checkCombo(storeId, ci).available) {
                result.add(ci);
            }
        }
        return result;
    }

    /** 套餐条目可售性：委托 ComboService 校验（子项在店可售、未售罄、套餐已上架） */
    private Availability checkCombo(Long storeId, CartItem ci) {
        if (ci.getQuantity() > MAX_QUANTITY) {
            return Availability.no("单次购买数量不能超过 " + MAX_QUANTITY);
        }
        try {
            comboService.resolve(storeId, ci.getComboId(), ci.getQuantity());
            return Availability.yes();
        } catch (BizException e) {
            return Availability.no(e.getMessage());
        }
    }

    private Availability check(CartItem ci, Product p, ProductSku sku, StoreProduct sp) {
        if (p == null || !Integer.valueOf(1).equals(p.getStatus())) {
            return Availability.no("商品已下架");
        }
        if (sp == null || !Integer.valueOf(1).equals(sp.getStatus())) {
            return Availability.no("该门店暂不售卖");
        }
        if (Integer.valueOf(1).equals(p.getSoldOut()) || Integer.valueOf(1).equals(sp.getSoldOut())) {
            return Availability.no("商品已售罄");
        }
        if (sku == null || !Objects.equals(sku.getProductId(), p.getId())) {
            return Availability.no("规格已失效");
        }
        if (sku.getStock() != null && sku.getStock() != -1 && sku.getStock() < ci.getQuantity()) {
            return Availability.no("库存不足，仅剩 " + sku.getStock() + " 份");
        }
        if (ci.getQuantity() > MAX_QUANTITY) {
            return Availability.no("单次购买数量不能超过 " + MAX_QUANTITY);
        }
        return Availability.yes();
    }

    private record Availability(boolean available, String reason) {

        static Availability yes() {
            return new Availability(true, "");
        }

        static Availability no(String reason) {
            return new Availability(false, reason);
        }
    }

    /** 规格快照加价合计（分）：Σ extraPrice */
    private long specExtraOf(String specSnapshot) {
        if (specSnapshot == null || specSnapshot.isBlank()) {
            return 0L;
        }
        try {
            JsonNode arr = objectMapper.readTree(specSnapshot);
            long sum = 0L;
            for (JsonNode n : arr) {
                sum += n.path("extraPrice").asLong(0L);
            }
            return sum;
        } catch (Exception e) {
            return 0L;
        }
    }

    /** 小料快照加价合计（分）：Σ price × count */
    private long toppingAmountOf(String toppingSnapshot) {
        if (toppingSnapshot == null || toppingSnapshot.isBlank()) {
            return 0L;
        }
        try {
            JsonNode arr = objectMapper.readTree(toppingSnapshot);
            long sum = 0L;
            for (JsonNode n : arr) {
                sum += n.path("price").asLong(0L) * n.path("count").asLong(0L);
            }
            return sum;
        } catch (Exception e) {
            return 0L;
        }
    }

    private CartItem getOwnedItem(Long userId, Long itemId) {
        CartItem item = cartItemMapper.selectById(itemId);
        if (item == null || !Objects.equals(item.getUserId(), userId)) {
            throw new BizException(ResultCode.NOT_FOUND, "购物车条目不存在");
        }
        return item;
    }
}
