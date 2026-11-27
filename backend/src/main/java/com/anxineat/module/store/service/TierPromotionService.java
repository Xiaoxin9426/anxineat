package com.anxineat.module.store.service;

import com.anxineat.common.BizException;
import com.anxineat.common.ResultCode;
import com.anxineat.module.store.entity.StoreTierPromotion;
import com.anxineat.module.store.mapper.StoreTierPromotionMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 门店阶梯满减：订单级自动生效（无需领券），多档命中取最高档，不累加。
 * 基数 = 商品+小料小计（不含配送费）；与券/积分/等级折扣按固定链路并存（见补充设计 §2.3）。
 */
@Service
@RequiredArgsConstructor
public class TierPromotionService {

    private final StoreTierPromotionMapper mapper;

    /**
     * 计算订单命中的满减金额。
     *
     * @param storeId   门店
     * @param orderType PICKUP / DELIVERY
     * @param baseCents 满减基数（分）
     * @return 命中最高档的减免金额（分），未命中返回 0
     */
    public long match(Long storeId, String orderType, long baseCents) {
        List<StoreTierPromotion> tiers = mapper.selectEnabled(storeId, orderType);
        long best = 0;
        for (StoreTierPromotion t : tiers) {
            if (baseCents >= t.getThreshold() && t.getDiscount() > best) {
                best = t.getDiscount();
            }
        }
        return best;
    }

    public List<StoreTierPromotion> list(Long storeId) {
        return mapper.selectByStore(storeId);
    }

    @Transactional
    public void saveTiers(Long storeId, List<StoreTierPromotion> tiers) {
        for (StoreTierPromotion t : tiers) {
            validate(t);
            t.setStoreId(storeId);
            t.setChannel(t.getChannel() == null || t.getChannel().isBlank() ? "ALL" : t.getChannel());
            if (t.getId() == null) {
                t.setEnabled(1);
                mapper.insert(t);
            } else {
                mapper.updateById(t);
            }
        }
    }

    @Transactional
    public void removeTiers(Long storeId, List<Long> ids) {
        for (Long id : ids) {
            mapper.deleteById(id);
        }
    }

    private void validate(StoreTierPromotion t) {
        if (t.getThreshold() == null || t.getThreshold() <= 0
                || t.getDiscount() == null || t.getDiscount() <= 0
                || t.getDiscount() >= t.getThreshold()) {
            throw new BizException(ResultCode.PARAM_ERROR, "满减档需满足 0 < 立减 < 门槛");
        }
        if (!"ALL".equals(t.getChannel()) && !"PICKUP".equals(t.getChannel()) && !"DELIVERY".equals(t.getChannel())) {
            throw new BizException(ResultCode.PARAM_ERROR, "渠道需为 ALL / PICKUP / DELIVERY");
        }
    }
}
