package com.anxineat.config;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;

/**
 * 启动安全守卫（P0-03、P0-05）。
 *
 * <p>把"公网演示必须有强配置"变成启动时失败，而不是运行期靠人记得：
 * <ul>
 *   <li>支付渠道只允许 MOCK；</li>
 *   <li>public profile 必须提供独立 JWT_SECRET、关闭 DEV_MODE、配置 CORS 白名单；</li>
 *   <li>public 开启 mock 回调时必须配置共享令牌；</li>
 *   <li>public 必须提供 ADMIN_INIT_PASSWORD，且不能是默认口令。</li>
 * </ul>
 */
@Slf4j
@Component
public class SecurityStartupGuard {

    private static final String LOCAL_DEV_JWT_SECRET_PREFIX = "anxineat-local-dev-secret";

    @Value("${anxineat.security.public-demo:false}")
    private boolean publicDemo;

    @Value("${anxineat.jwt.secret:}")
    private String jwtSecret;

    @Value("${anxineat.dev-mode:false}")
    private boolean devMode;

    @Value("${anxineat.pay.channel:MOCK}")
    private String payChannel;

    @Value("${anxineat.pay.mock-callback.enabled:false}")
    private boolean mockCallbackEnabled;

    @Value("${anxineat.pay.mock-callback.require-token:true}")
    private boolean mockCallbackRequireToken;

    @Value("${anxineat.pay.mock-callback.token:}")
    private String mockCallbackToken;

    @Value("${anxineat.cors.allowed-origins:}")
    private String corsAllowedOrigins;

    @Value("${anxineat.config.expose-internal:false}")
    private boolean exposeInternal;

    @Value("${anxineat.admin.console.token:}")
    private String adminConsoleToken;

    @Value("${ADMIN_INIT_PASSWORD:}")
    private String adminInitPassword;

    private final Environment environment;

    public SecurityStartupGuard(Environment environment) {
        this.environment = environment;
    }

    @PostConstruct
    public void validate() {
        String profiles = environment.getActiveProfiles().length == 0
                ? "(default)" : String.join(",", environment.getActiveProfiles());
        log.info("Anxineat 启动配置：profiles={}, public-demo={}, dev-mode={}, pay-channel={}, mock-callback={}",
                profiles, publicDemo, devMode, payChannel, mockCallbackEnabled);

        if (!"MOCK".equalsIgnoreCase(payChannel)) {
            throw new IllegalStateException(
                    "PAY_CHANNEL=" + payChannel + " 不受支持。本项目只允许 MOCK 模拟支付；"
                            + "真实微信支付需先完成商户资质与回调验签后再单独启用。");
        }

        if (!publicDemo) {
            return;
        }

        if (isBlank(jwtSecret) || jwtSecret.length() < 32) {
            throw new IllegalStateException(
                    "public 模式必须设置 JWT_SECRET（至少 32 字节随机值）。生成示例：openssl rand -base64 48");
        }
        if (jwtSecret.startsWith(LOCAL_DEV_JWT_SECRET_PREFIX)) {
            throw new IllegalStateException(
                    "public 模式禁止使用 local profile 的开发 JWT 密钥，请通过 JWT_SECRET 注入独立随机值。");
        }
        if (devMode) {
            throw new IllegalStateException("public 模式必须设置 DEV_MODE=false，禁止使用固定验证码 1234。");
        }
        if (mockCallbackEnabled && mockCallbackRequireToken && isBlank(mockCallbackToken)) {
            throw new IllegalStateException(
                    "public 模式开启 mock 回调时必须设置 MOCK_CALLBACK_TOKEN，并禁止把令牌写入小程序前端。");
        }
        if (isBlank(corsAllowedOrigins) || corsAllowedOrigins.contains("*")) {
            throw new IllegalStateException(
                    "public 模式必须通过 CORS_ALLOWED_ORIGINS 显式配置允许来源，且不能使用 *。");
        }
        if (exposeInternal) {
            throw new IllegalStateException(
                    "public 模式禁止开启 /api/config/client 的内部信息（payChannel/devMode）。");
        }
        if (isBlank(adminInitPassword)) {
            throw new IllegalStateException(
                    "public 模式必须设置 ADMIN_INIT_PASSWORD，用于初始化/重置后台超管账号。");
        }
        if (isDefaultAdminPassword(adminInitPassword)) {
            throw new IllegalStateException("ADMIN_INIT_PASSWORD 不能使用 admin123/clerk123 等默认口令。");
        }
        if (isBlank(adminConsoleToken)) {
            log.warn("未设置 ADMIN_CONSOLE_TOKEN：公网后台仅允许本机/SSH 隧道访问，"
                    + "如需通过 Nginx 远程管理，请配置令牌并由 Nginx 注入 X-Admin-Console-Token。");
        }

        log.info("公网演示模式校验通过；CORS 允许来源：{}", Arrays.toString(corsAllowedOrigins.split(",")));
    }

    private boolean isDefaultAdminPassword(String password) {
        return "admin123".equals(password) || "clerk123".equals(password);
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
