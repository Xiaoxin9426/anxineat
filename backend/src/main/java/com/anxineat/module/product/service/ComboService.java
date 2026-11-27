package com.anxineat.module.product.service;

import com.anxineat.common.BizException;
import com.anxineat.common.ResultCode;
import com.anxineat.module.product.entity.Combo;
import com.anxineat.module.product.entity.ComboItem;
import com.anxineat.module.product.entity.Product;
import com.anxineat.module.product.entity.StoreCombo;
import com.anxineat.module.product.mapper.ComboItemMapper;
import com.anxineat.module.product.mapper.ComboMapper;
import com.anxineat.module.product.mapper.ProductMapper;
import com.anxineat.module.product.mapper.StoreComboMapper;
import com.anxineat.module.store.entity.StoreProduct;
import com.anxineat.module.store.mapper.StoreProductMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 套餐服务：CRUD + 下单解析 + 菜单聚合。
 *
 * <p>金额一律【分】，服务端重算不信任前端（与 {@link ProductService} 同一原则）。
 * 套餐价 = combo.comboPrice + 门店加价；子项单点合计 = Σ(SKU价+门店加价)×数量。
 * 创建/编辑子项时强校验套餐价 < 单点合计，否则拒绝保存。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ComboService {

    private final ComboMapper comboMapper;
    private final ComboItemMapper comboItemMapper;
    private final StoreComboMapper storeComboMapper;
    private final ProductMapper productMapper;
    private final StoreProductMapper storeProductMapper;

    // ==================== 菜单聚合 ====================

    /** 门店上架套餐（含可售性判定），供菜单「套餐」分组 */
    public List<ComboVO> menuCombos(Long storeId) {
        List<StoreCombo> scs = storeComboMapper.selectByStore(storeId);
        if (scs.isEmpty()) {
            return List.of();
        }
        Map<Long, StoreCombo> scMap = scs.stream().collect(Collectors.toMap(StoreCombo::getComboId, Function.identity(), (a, b) -> a));
        List<Long> comboIds = scs.stream().map(StoreCombo::getComboId).toList();
        List<Combo> combos = comboMapper.selectBatchIds(comboIds).stream()
                .filter(c -> Integer.valueOf(1).equals(c.getStatus()))
                .toList();
        Map<Long, Combo> comboMap = combos.stream().collect(Collectors.toMap(Combo::getId, Function.identity()));
        Map<Long, List<ComboItem>> itemMap = comboItemMapper.selectByCombos(comboIds).stream()
                .collect(Collectors.groupingBy(ComboItem::getComboId));

        // 子项单点合计需门店加价，取门店商品关系
        Map<Long, StoreProduct> spMap = storeProductMapper.selectByStore(storeId).stream()
                .collect(Collectors.toMap(StoreProduct::getProductId, Function.identity(), (a, b) -> a));
        List<Product> products = productMapper.selectBatchIds(
                itemMap.values().stream().flatMap(List::stream).map(ComboItem::getProductId).distinct().toList());
        Map<Long, Product> productMap = products.stream().collect(Collectors.toMap(Product::getId, Function.identity()));

        List<ComboVO> result = new ArrayList<>();
        for (Combo c : combos) {
            StoreCombo sc = scMap.get(c.getId());
            List<ComboItem> items = itemMap.getOrDefault(c.getId(), List.of());
            ComboVO vo = new ComboVO();
            vo.setId(c.getId());
            vo.setCategoryId(c.getCategoryId());
            vo.setName(c.getName());
            vo.setDescription(c.getDescription());
            vo.setImage(c.getImage());
            long diff = sc.getPriceDiff() == null ? 0L : sc.getPriceDiff();
            vo.setStorePrice(c.getComboPrice() + diff);
            vo.setSingleTotal(comboSingleTotal(items, spMap, productMap));

            // 可售性：门店上架 ∧ 未独立售罄 ∧ 各子项商品在门店可售 ∧ 子项 SKU 有库存
            String reason = availabilityReason(c, sc, items, spMap, productMap);
            vo.setAvailable(reason == null);
            vo.setSoldOutReason(reason == null ? "" : reason);
            vo.setItemNames(items.stream()
                    .map(it -> productMap.get(it.getProductId()) == null
                            ? "?" : productMap.get(it.getProductId()).getName() + "×" + it.getQuantity())
                    .collect(Collectors.toList()));
            result.add(vo);
        }
        return result;
    }

    /** 子项单点合计（分）= Σ(SKU 基准价 + 门店加价) × 数量 */
    private long comboSingleTotal(List<ComboItem> items, Map<Long, StoreProduct> spMap, Map<Long, Product> productMap) {
        long total = 0L;
        for (ComboItem it : items) {
            Product p = productMap.get(it.getProductId());
            if (p == null) {
                continue;
            }
            StoreProduct sp = spMap.get(p.getId());
            long diff = sp == null || sp.getPriceDiff() == null ? 0L : sp.getPriceDiff();
            total += (p.getBasePrice() + diff) * it.getQuantity();
        }
        return total;
    }

    private String availabilityReason(Combo c, StoreCombo sc, List<ComboItem> items,
                                       Map<Long, StoreProduct> spMap, Map<Long, Product> productMap) {
        if (sc == null || !Integer.valueOf(1).equals(sc.getStatus())) {
            return "门店未上架";
        }
        if (Integer.valueOf(1).equals(sc.getSoldOut())) {
            return "已售罄";
        }
        if (items.isEmpty()) {
            return "套餐未配置子项";
        }
        for (ComboItem it : items) {
            Product p = productMap.get(it.getProductId());
            if (p == null || !Integer.valueOf(1).equals(p.getStatus())) {
                return "「" + (p == null ? "子项" : p.getName()) + "」已下架";
            }
            if (Integer.valueOf(1).equals(p.getSoldOut())) {
                return "「" + p.getName() + "」已售罄";
            }
            StoreProduct sp = spMap.get(p.getId());
            if (sp == null || !Integer.valueOf(1).equals(sp.getStatus()) || Integer.valueOf(1).equals(sp.getSoldOut())) {
                return "「" + p.getName() + "」在该门店不可售";
            }
        }
        return null;
    }

    // ==================== 下单解析 ====================

    /** 套餐条目解析结果：子项 + 单点合计 + 套餐单价 + 展示名 */
    public record ResolvedCombo(Long comboId, String name, String image,
                                Long unitPrice, Long singleTotal,
                                List<String> itemNames, List<ComboItem> items) {
    }

    /** 解析并校验某门店下单的套餐条目 */
    public ResolvedCombo resolve(Long storeId, Long comboId, int quantity) {
        Combo c = comboMapper.selectById(comboId);
        if (c == null || !Integer.valueOf(1).equals(c.getStatus())) {
            throw new BizException(ResultCode.PRODUCT_OFF_SHELF, "套餐不存在");
        }
        StoreCombo sc = storeComboMapper.selectOne(storeId, comboId);
        if (sc == null || !Integer.valueOf(1).equals(sc.getStatus()) || Integer.valueOf(1).equals(sc.getSoldOut())) {
            throw new BizException(ResultCode.PRODUCT_NOT_IN_STORE, "该门店暂不售卖此套餐");
        }
        List<ComboItem> items = comboItemMapper.selectByCombo(comboId);
        if (items.isEmpty()) {
            throw new BizException(ResultCode.PARAM_ERROR, "套餐未配置子项");
        }

        long diff = sc.getPriceDiff() == null ? 0L : sc.getPriceDiff();
        long unitPrice = c.getComboPrice() + diff;

        Map<Long, Product> pmap = productMapper.selectBatchIds(
                items.stream().map(ComboItem::getProductId).distinct().toList())
                .stream().collect(Collectors.toMap(Product::getId, Function.identity()));
        Map<Long, StoreProduct> spMap = storeProductMapper.selectByStore(storeId).stream()
                .collect(Collectors.toMap(StoreProduct::getProductId, Function.identity(), (a, b) -> a));

        long single = 0L;
        List<String> names = new ArrayList<>();
        for (ComboItem it : items) {
            Product p = pmap.get(it.getProductId());
            if (p == null || !Integer.valueOf(1).equals(p.getStatus()) || Integer.valueOf(1).equals(p.getSoldOut())) {
                throw new BizException(ResultCode.PRODUCT_SOLD_OUT, "「" + (p == null ? "子项" : p.getName()) + "」不可售");
            }
            StoreProduct sp = spMap.get(it.getProductId());
            if (sp == null || !Integer.valueOf(1).equals(sp.getStatus()) || Integer.valueOf(1).equals(sp.getSoldOut())) {
                throw new BizException(ResultCode.PRODUCT_NOT_IN_STORE, "「" + p.getName() + "」在该门店暂不售卖");
            }
            long childDiff = sp.getPriceDiff() == null ? 0L : sp.getPriceDiff();
            single += (p.getBasePrice() + childDiff) * it.getQuantity();
            names.add(p.getName() + "×" + it.getQuantity());
        }
        return new ResolvedCombo(c.getId(), c.getName(), c.getImage(), unitPrice, single, names, items);
    }

    /** 套餐价（含门店加价）× 数量，作为该条目的 totalPrice；用于金额拆分 */
    public long comboTotalPrice(Long storeId, Long comboId, int quantity) {
        Combo c = comboMapper.selectById(comboId);
        StoreCombo sc = storeComboMapper.selectOne(storeId, comboId);
        long diff = sc == null || sc.getPriceDiff() == null ? 0L : sc.getPriceDiff();
        return (c.getComboPrice() + diff) * quantity;
    }

    // ==================== 后台 CRUD ====================

    @Transactional
    public Combo upsert(ComboInput in) {
        if (in.getCategoryId() == null || in.getName() == null || in.getName().isBlank()) {
            throw new BizException(ResultCode.PARAM_ERROR, "套餐需指定分类与名称");
        }
        Combo c;
        if (in.getId() == null) {
            c = new Combo();
            c.setStatus(1);
            c.setSort(in.getSort() == null ? 0 : in.getSort());
            c.setComboPrice(in.getComboPrice() == null ? 0L : in.getComboPrice());
        } else {
            c = comboMapper.selectById(in.getId());
            if (c == null) {
                throw new BizException(ResultCode.NOT_FOUND, "套餐不存在");
            }
            if (in.getComboPrice() != null) {
                c.setComboPrice(in.getComboPrice());
            }
            if (in.getSort() != null) {
                c.setSort(in.getSort());
            }
        }
        c.setCategoryId(in.getCategoryId());
        c.setName(in.getName());
        c.setDescription(in.getDescription());
        c.setImage(in.getImage());
        if (in.getStatus() != null) {
            c.setStatus(in.getStatus());
        }
        if (in.getId() == null) {
            comboMapper.insert(c);
        } else {
            comboMapper.updateById(c);
        }
        if (in.getItems() != null) {
            saveItems(c.getId(), in.getItems());
        }
        return comboMapper.selectById(c.getId());
    }

    /** 编辑子项：整体替换，并校验套餐价低于单点合计（默认门店加价 0） */
    @Transactional
    public void saveItems(Long comboId, List<ComboItemInput> inputs) {
        comboItemMapper.deleteByCombo(comboId);
        if (inputs != null) {
            for (ComboItemInput ii : inputs) {
                ComboItem ci = new ComboItem();
                ci.setComboId(comboId);
                ci.setProductId(ii.getProductId());
                ci.setSkuId(ii.getSkuId());
                ci.setQuantity(ii.getQuantity() == null ? 1 : Math.max(1, ii.getQuantity()));
                comboItemMapper.insert(ci);
            }
        }
        validatePrice(comboId);
    }

    private void validatePrice(Long comboId) {
        Combo c = comboMapper.selectById(comboId);
        List<ComboItem> items = comboItemMapper.selectByCombo(comboId);
        if (items.isEmpty()) {
            return;
        }
        Map<Long, Product> pmap = productMapper.selectBatchIds(
                items.stream().map(ComboItem::getProductId).distinct().toList())
                .stream().collect(Collectors.toMap(Product::getId, Function.identity()));
        long single = 0;
        for (ComboItem it : items) {
            Product p = pmap.get(it.getProductId());
            if (p != null) {
                single += p.getBasePrice() * it.getQuantity();
            }
        }
        c.setMinComboPrice(single);
        long comboPrice = c.getComboPrice() == null ? 0L : c.getComboPrice();
        if (single > 0 && comboPrice >= single) {
            comboMapper.updateById(c);
            throw new BizException(ResultCode.PARAM_ERROR,
                    "套餐价必须低于子项单点合计（合计 " + single + " 分）");
        }
        comboMapper.updateById(c);
    }

    public List<Combo> list() {
        return comboMapper.selectAllActive();
    }

    public void delete(Long comboId) {
        comboMapper.deleteById(comboId);
        comboItemMapper.deleteByCombo(comboId);
        storeComboMapper.deleteByCombo(comboId);
    }

    /** 门店上架/下架/独立售罄 */
    @Transactional
    public void setStoreFlag(Long storeId, Long comboId, Integer onSale, Integer soldOut) {
        StoreCombo sc = storeComboMapper.selectOne(storeId, comboId);
        if (sc == null) {
            sc = new StoreCombo();
            sc.setStoreId(storeId);
            sc.setComboId(comboId);
            sc.setPriceDiff(0L);
            sc.setStatus(1);
            sc.setSoldOut(0);
            if (onSale != null) {
                sc.setStatus(onSale);
            }
            if (soldOut != null) {
                sc.setSoldOut(soldOut);
            }
            storeComboMapper.insert(sc);
            return;
        }
        if (onSale != null) {
            sc.setStatus(onSale);
        }
        if (soldOut != null) {
            sc.setSoldOut(soldOut);
        }
        storeComboMapper.updateById(sc);
    }

    // ==================== DTO ====================

    @lombok.Data
    public static class ComboVO {
        private Long id;
        private Long categoryId;
        private String name;
        private String description;
        private String image;
        private Long storePrice;
        private Long singleTotal;
        private Boolean available;
        private String soldOutReason;
        private List<String> itemNames;
    }

    @lombok.Data
    public static class ComboInput {
        private Long id;
        private Long categoryId;
        private String name;
        private String description;
        private String image;
        private Long comboPrice;
        private Integer sort;
        private Integer status;
        private List<ComboItemInput> items;
    }

    @lombok.Data
    public static class ComboItemInput {
        private Long productId;
        private Long skuId;
        private Integer quantity;
    }
}
