package com.anxineat.controller;

import com.anxineat.common.R;
import com.anxineat.module.store.service.GeoService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 地理位置公开接口（免鉴权）：定位匹配附近门店用。
 */
@RestController
@RequestMapping("/api/geo")
@RequiredArgsConstructor
public class GeoController {

    private final GeoService geoService;

    /** 逆地理编码：经纬度 → 省/市/区/地址；未配置 Key 时 data 为 null */
    @GetMapping("/reverse")
    public R<GeoService.GeoResult> reverse(@RequestParam double lat,
                                           @RequestParam double lng) {
        return R.ok(geoService.reverse(lat, lng));
    }

    /** 前端据此判断是否可自动识别城市（false 时走手动选城市） */
    @GetMapping("/enabled")
    public R<Boolean> enabled() {
        return R.ok(geoService.isEnabled());
    }
}
