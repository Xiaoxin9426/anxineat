package com.anxineat.config;

import com.anxineat.security.AdminAuthInterceptor;
import com.anxineat.security.UserAuthInterceptor;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;

/**
 * Web 层配置：CORS + 鉴权拦截器挂载。
 *
 * <p>免鉴权：门店、商品、分类、登录、公开配置、微信支付通知、健康检查。
 * 其余 /api/** 需用户 token；/api/admin/** 需管理员 token（登录接口除外）。
 *
 * <p>模拟支付回调不再免鉴权：必须携带用户 token，并在 PaymentService 中校验订单归属。
 */
@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    private final UserAuthInterceptor userAuthInterceptor;
    private final AdminAuthInterceptor adminAuthInterceptor;

    @Value("${anxineat.cors.allowed-origins:}")
    private String allowedOrigins;

    private static final String[] PUBLIC_PATTERNS = {
            "/api/store/**",
            "/api/product/**",
            "/api/category/**",
            "/api/auth/**",
            "/api/config/**",
            "/api/banner/**",
            "/api/geo/**",
            "/api/pay/callback/**",
            "/api/pay/wechat/notify",
            "/api/health",
    };

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toArray(String[]::new);
        if (origins.length == 0) {
            // 未配置来源时保持同源策略，不返回任何跨域允许头。
            return;
        }
        registry.addMapping("/api/**")
                .allowedOriginPatterns(origins)
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                // 当前使用 Bearer token，不依赖 Cookie，禁止携带凭据。
                .allowCredentials(false)
                .maxAge(3600);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(userAuthInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns(PUBLIC_PATTERNS)
                .excludePathPatterns("/api/admin/**");

        registry.addInterceptor(adminAuthInterceptor)
                .addPathPatterns("/api/admin/**")
                .excludePathPatterns("/api/admin/login");
    }
}
