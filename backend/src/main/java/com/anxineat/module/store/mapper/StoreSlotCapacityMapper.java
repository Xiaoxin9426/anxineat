package com.anxineat.module.store.mapper;

import com.anxineat.module.store.entity.StoreSlotCapacity;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface StoreSlotCapacityMapper extends BaseMapper<StoreSlotCapacity> {

    @Select("SELECT * FROM store_slot_capacity WHERE store_id = #{storeId} AND enabled = 1 LIMIT 1")
    StoreSlotCapacity selectEnabled(@Param("storeId") Long storeId);
}
