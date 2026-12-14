package com.anxineat.module.admin.mapper;

import com.anxineat.module.admin.entity.AdminUser;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AdminUserMapper extends BaseMapper<AdminUser> {

    @Select("SELECT * FROM admin_user WHERE username = #{username} AND status = 1")
    AdminUser selectByUsername(String username);

    /** 不筛选 status，供启动初始化判断账号是否存在/是否需要重置默认口令。 */
    @Select("SELECT * FROM admin_user WHERE username = #{username} ORDER BY id LIMIT 1")
    AdminUser selectByUsernameAnyStatus(String username);
}
