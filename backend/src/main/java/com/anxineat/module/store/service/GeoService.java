package com.anxineat.module.store.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.concurrent.ConcurrentHashMap;

/**
 * 逆地理编码：经纬度 → 省 / 市 / 区 / 地址（腾讯位置服务 WebService API）。
 *
 * <p>用途：小程序 wx.getLocation 只给坐标，拿不到用户所在城市。
 * 通过本服务把坐标解析为城市，才能用真实城市匹配附近门店。
 *
 * <p>约定：
 * <ul>
 *   <li>Key 只从环境变量 {@code TENCENT_MAP_KEY} 注入，不落仓库/日志；</li>
 *   <li>未配置 Key 时返回 null，前端降级为「手动选城市」，不影响主流程；</li>
 *   <li>同一点位结果本地缓存（默认 10 分钟），避免重复消耗配额。</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GeoService {

    private static final String API = "https://apis.map.qq.com/ws/geocoder/v1/";

    private final ObjectMapper objectMapper;
    private final RestTemplate rest = new RestTemplate();

    @Value("${anxineat.map.tencent-key:}")
    private String tencentKey;
    @Value("${anxineat.map.cache-minutes:10}")
    private int cacheMinutes;

    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public boolean isEnabled() {
        return tencentKey != null && !tencentKey.isBlank();
    }

    /** 逆地理编码；未配置 Key 或调用失败时返回 null（调用方需降级处理） */
    public GeoResult reverse(double lat, double lng) {
        if (!isEnabled()) {
            return null;
        }
        // 约 110 米粒度做缓存键，避免同一点位频繁调用
        String cacheKey = String.format("%.3f,%.3f", lat, lng);
        Cached hit = cache.get(cacheKey);
        long ttl = Math.max(1, cacheMinutes) * 60_000L;
        if (hit != null && System.currentTimeMillis() - hit.ts < ttl) {
            return hit.value;
        }

        try {
            String url = API + "?location=" + lat + "," + lng + "&key=" + tencentKey + "&get_poi=0";
            String body = rest.getForObject(url, String.class);
            JsonNode root = objectMapper.readTree(body);
            int status = root.path("status").asInt(-1);
            if (status != 0) {
                log.warn("腾讯逆地理编码失败 status={} message={}", status, root.path("message").asText(""));
                return null;
            }
            JsonNode result = root.path("result");
            JsonNode comp = result.path("address_component");
            GeoResult geo = new GeoResult(
                    comp.path("province").asText(""),
                    comp.path("city").asText(""),
                    comp.path("district").asText(""),
                    result.path("address").asText(""));
            if (geo.city().isBlank() && geo.province().isBlank()) {
                return null;
            }
            cache.put(cacheKey, new Cached(geo, System.currentTimeMillis()));
            return geo;
        } catch (Exception e) {
            // 不记录 URL（含 key），仅记录异常类型
            log.warn("腾讯逆地理编码异常: {}", e.getClass().getSimpleName());
            return null;
        }
    }

    private record Cached(GeoResult value, long ts) {
    }

    /** 逆地理结果。city 可能是空串（直辖市等），调用方需兼容。 */
    public record GeoResult(String province, String city, String district, String address) {
    }
}
