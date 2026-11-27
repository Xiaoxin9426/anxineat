package com.anxineat.module.product.mapper;

import com.anxineat.module.product.entity.ComboItem;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ComboItemMapper extends BaseMapper<ComboItem> {

    @Select("SELECT * FROM combo_item WHERE combo_id = #{comboId} ORDER BY id ASC")
    List<ComboItem> selectByCombo(@Param("comboId") Long comboId);

    @Select("""
            <script>
            SELECT * FROM combo_item WHERE combo_id IN
            <foreach collection='comboIds' item='id' open='(' separator=',' close=')'>#{id}</foreach>
            </script>
            """)
    List<ComboItem> selectByCombos(@Param("comboIds") List<Long> comboIds);

    @Delete("DELETE FROM combo_item WHERE combo_id = #{comboId}")
    int deleteByCombo(@Param("comboId") Long comboId);
}
