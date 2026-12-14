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
 * 公网支付入口保护（P0-01、P0-05）。
 *
 * <ul>
 *   <li>mock 回调默认关闭；开启后若要求共享令牌，必须携带 {@code X-Mock-Callback-Token}。</li>
 *   <li>支付渠道非 WECHAT_JSAPI 时，微信回调路由直接 404，避免未启用真实支付却暴露入口。</li>
 * </ul>
 *
 * <p>订单归属校验仍在 PaymentService 内完成，本过滤器只负责入口开关与共享令牌。
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
@RequiredArgsConstructor
public class PublicExposureFilter extends OncePerRequestFilter {

    private static final String MOCK_TOKEN_HEADER = "X-Mock-Callback-Token";

    private final ObjectMapper objectMapper;

    @Value("${anxineat.pay.channel:MOCK}")
    private String payChannel;

    @Value("${anxineat.pay.mock-callback.enabled:false}")
    private boolean mockCallbackEnabled;

    @Value("${anxineat.pay.mock-callback.require-token:true}")
    private boolean mockCallbackRequireToken;

    @Value("${anxineat.pay.mock-callback.token:}")
    private String mockCallbackToken;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();

        if ("/api/pay/wechat/notify".equals(path)
                && !"WECHAT_JSAPI".equalsIgnoreCase(payChannel)) {
            writeFail(response, HttpServletResponse.SC_NOT_FOUND, ResultCode.NOT_FOUND);
            return;
        }

        if (path.startsWith("/api/pay/mock/")) {
            if (!mockCallbackEnabled) {
                writeFail(response, HttpServletResponse.SC_NOT_FOUND, ResultCode.NOT_FOUND);
                return;
            }
            if (mockCallbackRequireToken && !hasValidMockToken(request)) {
                log.warn("拒绝 mock 支付回调：共享令牌缺失或不匹配，ip={}", request.getRemoteAddr());
                writeFail(response, HttpServletResponse.SC_FORBIDDEN, ResultCode.FORBIDDEN);
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean hasValidMockToken(HttpServletRequest request) {
        if (mockCallbackToken == null || mockCallbackToken.isBlank()) {
            return false;
        }
        String provided = request.getHeader(MOCK_TOKEN_HEADER);
        if (provided == null || provided.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                mockCallbackToken.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8));
    }

    private void writeFail(HttpServletResponse response, int status, ResultCode code) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(objectMapper.writeValueAsString(R.fail(code)));
    }
}
