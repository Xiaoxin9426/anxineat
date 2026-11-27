package com.anxineat.controller;

import com.anxineat.common.R;
import com.anxineat.module.system.service.OssService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * 后台图片上传（管理员鉴权，/api/admin/** 由 AdminAuthInterceptor 统一保护）。
 *
 * <p>multipart/form-data：字段 file；可选 dir = product / combo / banner / avatar。
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class UploadController {

    private final OssService ossService;

    @PostMapping("/upload")
    public R<OssService.UploadResult> upload(@RequestParam("file") MultipartFile file,
                                             @RequestParam(required = false) String dir) {
        return R.ok(ossService.upload(file, dir));
    }

    /** 后台据此决定是否显示上传按钮 / 提示配置 OSS */
    @GetMapping("/upload/enabled")
    public R<Boolean> enabled() {
        return R.ok(ossService.isEnabled());
    }
}
