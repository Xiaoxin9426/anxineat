package com.anxineat.module.store.mapper;

import com.anxineat.module.store.entity.StoreTierPromotion;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface StoreTierPromotionMapper extends BaseMapper<StoreTierPromotion> {

    @Select("SELECT * FROM store_tier_promotion WHERE store_id = #{storeId} AND enabled = 1 AND channel IN ('ALL', #{orderType}) ORDER BY threshold ASC")
    List<StoreTierPromotion> selectEnabled(@Param("storeId") Long storeId, @Param("orderType") String orderType);

    @Select("SELECT * FROM store_tier_promotion WHERE store_id = #{storeId} ORDER BY threshold ASC")
    List<StoreTierPromotion> selectByStore(@Param("storeId") Long storeId);

    @Update("DELETE FROM store_tier_promotion WHERE store_id = #{storeId}")
    int deleteByStore(@Param("storeId") Long storeId);

    @Update("UPDATE store_tier_promotion SET enabled = 0, updated_at = NOW() WHERE store_id = #{storeId}")
    int disableAll(@Param("storeId") Long storeId);
}
