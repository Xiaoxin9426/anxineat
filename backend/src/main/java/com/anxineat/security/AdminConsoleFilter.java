package com.anxineat.security;

import com.anxineat.common.R;
import com.anxineat.common.ResultCode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * 后台控制台访问保护（P0-04）。
 *
 * <p>保护范围：{@code /admin/**} 静态后台页与 {@code /api/admin/**} 后台接口。
 * 规则：
 * <ul>
 *   <li>本机（回环地址）请求放行，便于 SSH 隧道/服务器本机访问；</li>
 *   <li>非本机请求必须携带 {@code X-Admin-Console-Token}，且与 ADMIN_CONSOLE_TOKEN 一致；</li>
 *   <li>其余一律 403，避免后台页面与后台接口直接暴露在公网。</li>
 * </ul>
 *
 * <p>公网推荐第一层仍由 Nginx Basic Auth + IP 白名单拦截，本过滤器作为应用层兜底。
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
@RequiredArgsConstructor
public class AdminConsoleFilter extends OncePerRequestFilter {

    private static final String TOKEN_HEADER = "X-Admin-Console-Token";

    private final ObjectMapper objectMapper;

    @Value("${anxineat.admin.console.token:}")
    private String consoleToken;

    @Value("${anxineat.admin.console.trust-forwarded-for:false}")
    private boolean trustForwardedFor;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean protectedPath = "/admin".equals(path)
                || path.startsWith("/admin/")
                || path.startsWith("/api/admin/");
        if (!protectedPath) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = resolveClientIp(request);
        if (isLoopback(clientIp) || hasValidToken(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        log.warn("拒绝后台访问：path={}, ip={}", path, clientIp);
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        if (path.startsWith("/api/")) {
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write(objectMapper.writeValueAsString(R.fail(ResultCode.FORBIDDEN)));
        } else {
            response.setContentType("text/plain;charset=UTF-8");
            response.getWriter().write("Forbidden");
        }
    }

    /**
     * 仅在后端明确位于自有 Nginx 之后时信任 X-Forwarded-For。
     * 取最后一个地址（Nginx 追加的真实对端），避免客户端伪造首个地址绕过。
     */
    private String resolveClientIp(HttpServletRequest request) {
        String ip = request.getRemoteAddr();
        if (trustForwardedFor) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                String[] parts = forwarded.split(",");
                ip = parts[parts.length - 1].trim();
            }
        }
        return stripPort(ip);
    }

    private String stripPort(String ip) {
        if (ip == null) {
            return null;
        }
        String value = ip.trim();
        if (value.startsWith("[")) {
            int end = value.indexOf(']');
            return end > 0 ? value.substring(1, end) : value;
        }
        int firstColon = value.indexOf(':');
        if (firstColon > 0 && firstColon == value.lastIndexOf(':')) {
            // IPv4:port
            return value.substring(0, firstColon);
        }
        return value;
    }

    private boolean isLoopback(String ip) {
        return "127.0.0.1".equals(ip)
                || "::1".equals(ip)
                || "0:0:0:0:0:0:0:1".equals(ip)
                || "localhost".equalsIgnoreCase(ip);
    }

    private boolean hasValidToken(HttpServletRequest request) {
        if (consoleToken == null || consoleToken.isBlank()) {
            return false;
        }
        String provided = request.getHeader(TOKEN_HEADER);
        if (provided == null || provided.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                consoleToken.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8));
    }
}
