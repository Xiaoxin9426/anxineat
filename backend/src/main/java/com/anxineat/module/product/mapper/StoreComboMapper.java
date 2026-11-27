package com.anxineat.module.product.mapper;

import com.anxineat.module.product.entity.StoreCombo;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface StoreComboMapper extends BaseMapper<StoreCombo> {

    @Select("SELECT * FROM store_combo WHERE store_id = #{storeId} AND status = 1")
    List<StoreCombo> selectByStore(@Param("storeId") Long storeId);

    @Select("SELECT * FROM store_combo WHERE store_id = #{storeId} AND combo_id = #{comboId}")
    StoreCombo selectOne(@Param("storeId") Long storeId, @Param("comboId") Long comboId);

    @Update("UPDATE store_combo SET status = 0, updated_at = NOW() WHERE combo_id = #{comboId}")
    int offAllByCombo(@Param("comboId") Long comboId);

    @Update("UPDATE store_combo SET sold_out = #{soldOut}, updated_at = NOW() WHERE store_id = #{storeId} AND combo_id = #{comboId}")
    int setSoldOut(@Param("storeId") Long storeId, @Param("comboId") Long comboId, @Param("soldOut") int soldOut);

    @Update("UPDATE store_combo SET status = #{status}, updated_at = NOW() WHERE store_id = #{storeId} AND combo_id = #{comboId}")
    int setStatus(@Param("storeId") Long storeId, @Param("comboId") Long comboId, @Param("status") int status);

    @Delete("DELETE FROM store_combo WHERE combo_id = #{comboId}")
    int deleteByCombo(@Param("comboId") Long comboId);
}
