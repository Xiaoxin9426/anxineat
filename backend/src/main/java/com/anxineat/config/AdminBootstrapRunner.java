package com.anxineat.config;

import com.anxineat.module.admin.entity.AdminUser;
import com.anxineat.module.admin.mapper.AdminUserMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * 后台默认口令治理（P0-03）。
 *
 * <p>seed.sql 中的 admin/admin123、clerk1/clerk123 只适合本地演示。为了避免公网演示沿用默认口令：
 * <ul>
 *   <li>public：必须提供 ADMIN_INIT_PASSWORD；不存在超管时创建，存在且仍为默认口令时重置；</li>
 *   <li>public：其余仍使用默认口令的账号（含 clerk1/clerk2）统一禁用；</li>
 *   <li>local：仅在 ADMIN_INIT_PASSWORD 显式提供且超管不存在时创建，不覆盖已有账号。</li>
 * </ul>
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 30)
@RequiredArgsConstructor
public class AdminBootstrapRunner implements ApplicationRunner {

    private static final BCryptPasswordEncoder BCRYPT = new BCryptPasswordEncoder();
    private static final List<String> DEFAULT_PASSWORDS = List.of("admin123", "clerk123");

    private final AdminUserMapper adminUserMapper;

    @Value("${anxineat.security.public-demo:false}")
    private boolean publicDemo;

    @Value("${ADMIN_INIT_USERNAME:admin}")
    private String initUsername;

    @Value("${ADMIN_INIT_PASSWORD:}")
    private String initPassword;

    @Value("${anxineat.admin.disable-default-accounts:true}")
    private boolean disableDefaultAccounts;

    @Override
    public void run(ApplicationArguments args) {
        if (publicDemo && isBlank(initPassword)) {
            throw new IllegalStateException("public 模式必须设置 ADMIN_INIT_PASSWORD。");
        }

        AdminUser target = adminUserMapper.selectByUsernameAnyStatus(initUsername);
        if (target == null) {
            if (isBlank(initPassword)) {
                log.warn("未找到后台账号 {}，且未设置 ADMIN_INIT_PASSWORD，跳过初始化（仅本地允许）。", initUsername);
            } else {
                adminUserMapper.insert(newAdmin(initUsername, initPassword));
                log.warn("已初始化后台超管账号 {}（密码来自 ADMIN_INIT_PASSWORD，未写入日志）。", initUsername);
            }
        } else if (publicDemo && matchesAnyDefault(target.getPassword()) && !isBlank(initPassword)) {
            target.setPassword(BCRYPT.encode(initPassword));
            adminUserMapper.updateById(target);
            log.warn("后台账号 {} 仍使用默认口令，已在 public 模式下重置。", initUsername);
        }

        if (publicDemo && disableDefaultAccounts) {
            disableRemainingDefaultAccounts();
        }
    }

    private AdminUser newAdmin(String username, String rawPassword) {
        AdminUser admin = new AdminUser();
        admin.setUsername(username);
        admin.setPassword(BCRYPT.encode(rawPassword));
        admin.setRealName("超级管理员");
        admin.setRole(AdminUser.ROLE_SUPER_ADMIN);
        admin.setStoreId(null);
        admin.setStatus(1);
        return admin;
    }

    /**
     * 禁用所有仍在使用默认口令的后台账号；保留刚初始化/重置的目标账号。
     */
    private void disableRemainingDefaultAccounts() {
        List<String> disabled = new ArrayList<>();
        for (AdminUser user : adminUserMapper.selectList(null)) {
            if (initUsername.equals(user.getUsername())) {
                continue;
            }
            if (user.getStatus() != null && user.getStatus() == 0) {
                continue;
            }
            if (matchesAnyDefault(user.getPassword())) {
                user.setStatus(0);
                adminUserMapper.updateById(user);
                disabled.add(user.getUsername());
            }
        }
        if (!disabled.isEmpty()) {
            log.warn("public 模式下已禁用仍使用默认口令的后台账号：{}", disabled);
        }
    }

    private boolean matchesAnyDefault(String encodedPassword) {
        if (encodedPassword == null || encodedPassword.isBlank()) {
            return false;
        }
        for (String raw : DEFAULT_PASSWORDS) {
            try {
                if (BCRYPT.matches(raw, encodedPassword)) {
                    return true;
                }
            } catch (IllegalArgumentException ignored) {
                // 非合法 BCrypt 哈希时不认为是默认口令。
            }
        }
        return false;
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
