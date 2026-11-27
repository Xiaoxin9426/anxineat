package com.anxineat.module.product.mapper;

import com.anxineat.module.product.entity.Combo;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ComboMapper extends BaseMapper<Combo> {

    @Select("SELECT * FROM combo WHERE status = 1 ORDER BY sort ASC, id ASC")
    List<Combo> selectAllActive();
}
