package com.anxineat.controller;

import com.anxineat.common.R;
import com.anxineat.module.product.entity.Combo;
import com.anxineat.module.product.entity.ProductTag;
import com.anxineat.module.product.mapper.ProductTagMapper;
import com.anxineat.module.product.service.ComboService;
import com.anxineat.module.store.entity.StoreSlotCapacity;
import com.anxineat.module.store.entity.StoreTierPromotion;
import com.anxineat.module.store.mapper.StoreSlotCapacityMapper;
import com.anxineat.module.store.mapper.StoreSlotLoadMapper;
import com.anxineat.module.store.service.SlotService;
import com.anxineat.module.store.service.TierPromotionService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 后台增强管理端点：商品标签 / 阶梯满减 / 预约时段容量 / 套餐。
 * 挂在 /api/admin/** 下，由 AdminAuthInterceptor 保护。
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminEnhancementController {

    private final ProductTagMapper tagMapper;
    private final TierPromotionService tierService;
    private final SlotService slotService;
    private final StoreSlotCapacityMapper slotCapacityMapper;
    private final StoreSlotLoadMapper slotLoadMapper;
    private final ComboService comboService;
    private final com.anxineat.module.product.mapper.ComboItemMapper comboItemMapper;

    // ==================== 商品标签 ====================

    @GetMapping("/tags")
    public R<List<ProductTag>> tags() {
        return R.ok(tagMapper.selectAllActive());
    }

    @PostMapping("/tag")
    public R<Void> tagUpsert(@RequestBody ProductTag tag) {
        if (tag.getId() == null) {
            tagMapper.insert(tag);
        } else {
            tagMapper.updateById(tag);
        }
        return R.ok();
    }

    /** 整体替换某商品的标签关联 */
    @PostMapping("/product/{id}/tags")
    public R<Void> setProductTags(@PathVariable Long id, @RequestBody TagSetBody body) {
        tagMapper.deleteByProduct(id);
        int sort = 1;
        if (body.tagIds() != null) {
            for (Long tagId : body.tagIds()) {
                tagMapper.upsertRel(id, tagId, sort++);
            }
        }
        return R.ok();
    }

    private record TagSetBody(List<Long> tagIds) {
    }

    // ==================== 阶梯满减 ====================

    @GetMapping("/store/{id}/tiers")
    public R<List<StoreTierPromotion>> tiers(@PathVariable Long id) {
        return R.ok(tierService.list(id));
    }

    @PostMapping("/store/{id}/tiers")
    public R<Void> saveTiers(@PathVariable Long id, @RequestBody List<StoreTierPromotion> tiers) {
        tierService.saveTiers(id, tiers);
        return R.ok();
    }

    @DeleteMapping("/store/{id}/tiers")
    public R<Void> removeTiers(@PathVariable Long id, @RequestBody List<Long> ids) {
        tierService.removeTiers(id, ids);
        return R.ok();
    }

    // ==================== 预约时段容量 ====================

    @GetMapping("/store/{id}/slotCapacity")
    public R<StoreSlotCapacity> slotCapacity(@PathVariable Long id) {
        return R.ok(slotCapacityMapper.selectEnabled(id));
    }

    @PutMapping("/store/{id}/slotCapacity")
    public R<Void> saveSlotCapacity(@PathVariable Long id, @RequestBody SlotCapacityBody body) {
        StoreSlotCapacity cap = slotCapacityMapper.selectEnabled(id);
        if (cap == null) {
            cap = new StoreSlotCapacity();
            cap.setStoreId(id);
            cap.setEnabled(1);
        }
        if (body.slotMinutes() != null) {
            cap.setSlotMinutes(body.slotMinutes());
        }
        if (body.slotLimit() != null) {
            cap.setSlotLimit(body.slotLimit());
        }
        if (body.enabled() != null) {
            cap.setEnabled(body.enabled());
        }
        if (cap.getId() == null) {
            slotCapacityMapper.insert(cap);
        } else {
            slotCapacityMapper.updateById(cap);
        }
        return R.ok();
    }

    private record SlotCapacityBody(Integer slotMinutes, Integer slotLimit, Integer enabled) {
    }

    @GetMapping("/store/{id}/slotLoad")
    public R<Map<String, Object>> slotLoad(@PathVariable Long id,
                                           @RequestParam LocalDate date) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("PICKUP", slotService.slots(id, date, "PICKUP", 10));
        m.put("DELIVERY", slotService.slots(id, date, "DELIVERY", 10));
        return R.ok(m);
    }

    // ==================== 套餐 ====================

    @GetMapping("/combos")
    public R<List<Combo>> combos() {
        List<Combo> list = comboService.list();
        for (Combo c : list) {
            c.setItems(comboItemMapper.selectByCombo(c.getId()));
        }
        return R.ok(list);
    }

    @PostMapping("/combo")
    public R<Combo> comboUpsert(@RequestBody ComboService.ComboInput in) {
        return R.ok(comboService.upsert(in));
    }

    @DeleteMapping("/combo/{id}")
    public R<Void> comboDelete(@PathVariable Long id) {
        comboService.delete(id);
        return R.ok();
    }

    @PostMapping("/store/{storeId}/combo/{comboId}/flag")
    public R<Void> comboFlag(@PathVariable Long storeId, @PathVariable Long comboId,
                             @RequestBody ComboFlagBody body) {
        comboService.setStoreFlag(storeId, comboId, body.onSale(), body.soldOut());
        return R.ok();
    }

    private record ComboFlagBody(Integer onSale, Integer soldOut) {
    }
}
