package com.anxineat.module.system.service;

import com.aliyun.oss.OSS;
import com.aliyun.oss.OSSClientBuilder;
import com.aliyun.oss.model.ObjectMetadata;
import com.anxineat.common.BizException;
import com.anxineat.common.ResultCode;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * 阿里云 OSS 上传服务：非结构化资源（商品图 / 套餐图 / Banner）统一走这里。
 *
 * <p>安全约定：
 * <ul>
 *   <li>AccessKey 只从环境变量注入，绝不写入仓库、配置或日志；</li>
 *   <li>对象名随机化（UUID），避免覆盖与目录遍历；</li>
 *   <li>仅允许图片后缀与 ≤5MB，超出直接拒绝。</li>
 * </ul>
 * Bucket 需设「公共读」，返回的 URL 可直接被小程序/后台使用（可配 CDN 域名）。
 */
@Slf4j
@Service
public class OssService {

    private static final Set<String> ALLOWED_EXT = Set.of("jpg", "jpeg", "png", "webp", "gif");
    private static final long MAX_SIZE = 5 * 1024 * 1024L;
    private static final DateTimeFormatter DATE_PATH = DateTimeFormatter.ofPattern("yyyy/MM/dd");

    @Value("${anxineat.oss.enabled:false}")
    private boolean enabled;
    @Value("${anxineat.oss.endpoint:}")
    private String endpoint;
    @Value("${anxineat.oss.bucket:}")
    private String bucket;
    @Value("${anxineat.oss.access-key-id:}")
    private String accessKeyId;
    @Value("${anxineat.oss.access-key-secret:}")
    private String accessKeySecret;
    @Value("${anxineat.oss.public-host:}")
    private String publicHost;
    @Value("${anxineat.oss.dir-prefix:anxineat/}")
    private String dirPrefix;

    /** 客户端懒加载复用，避免每次上传都建连 */
    private volatile OSS client;

    /** OSS 是否可用（开关打开且四项凭证齐全） */
    public boolean isEnabled() {
        return enabled && notBlank(endpoint) && notBlank(bucket)
                && notBlank(accessKeyId) && notBlank(accessKeySecret);
    }

    /**
     * 上传图片并返回公共读 URL 与对象 key。
     *
     * @param file 上传文件
     * @param dir  业务子目录（product / combo / banner / avatar，非法字符会被剔除）
     */
    public UploadResult upload(MultipartFile file, String dir) {
        if (!isEnabled()) {
            throw new BizException(ResultCode.OSS_NOT_CONFIGURED);
        }
        if (file == null || file.isEmpty()) {
            throw new BizException(ResultCode.PARAM_ERROR, "上传文件为空");
        }
        if (file.getSize() > MAX_SIZE) {
            throw new BizException(ResultCode.UPLOAD_TOO_LARGE);
        }
        String ext = extOf(file.getOriginalFilename());
        if (!ALLOWED_EXT.contains(ext)) {
            throw new BizException(ResultCode.UPLOAD_TYPE_UNSUPPORTED);
        }

        String sub = notBlank(dir) ? dir.replaceAll("[^a-zA-Z0-9_-]", "") : "common";
        String key = normalizePrefix() + sub + "/" + LocalDate.now().format(DATE_PATH) + "/"
                + UUID.randomUUID().toString().replace("-", "") + "." + ext;

        ObjectMetadata meta = new ObjectMetadata();
        meta.setContentLength(file.getSize());
        meta.setContentType(contentTypeOf(ext));
        try (InputStream in = file.getInputStream()) {
            client().putObject(bucket, key, in, meta);
        } catch (Exception e) {
            // 不打印异常详情中的请求信息，避免泄露凭证；仅记录 key 与异常类型
            log.error("OSS 上传失败 key={} type={}", key, e.getClass().getSimpleName());
            throw new BizException(ResultCode.UPLOAD_FAILED);
        }
        return new UploadResult(urlOf(key), key);
    }

    private OSS client() {
        OSS c = client;
        if (c == null) {
            synchronized (this) {
                c = client;
                if (c == null) {
                    c = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
                    client = c;
                }
            }
        }
        return c;
    }

    /** 公共读 URL：优先用 public-host（CDN），否则 https://{bucket}.{endpoint}/{key} */
    private String urlOf(String key) {
        String host = notBlank(publicHost)
                ? publicHost.trim()
                : "https://" + bucket + "." + stripScheme(endpoint);
        if (host.endsWith("/")) {
            host = host.substring(0, host.length() - 1);
        }
        if (!host.startsWith("http")) {
            host = "https://" + host;
        }
        return host + "/" + key;
    }

    private String stripScheme(String ep) {
        return ep == null ? "" : ep.replaceFirst("^https?://", "");
    }

    private String normalizePrefix() {
        String p = notBlank(dirPrefix) ? dirPrefix.trim() : "";
        if (!p.isEmpty() && !p.endsWith("/")) {
            p += "/";
        }
        return p;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static String extOf(String name) {
        if (name == null) {
            return "";
        }
        int i = name.lastIndexOf('.');
        return i < 0 ? "" : name.substring(i + 1).toLowerCase(Locale.ROOT);
    }

    private static String contentTypeOf(String ext) {
        return switch (ext) {
            case "png" -> "image/png";
            case "webp" -> "image/webp";
            case "gif" -> "image/gif";
            default -> "image/jpeg";
        };
    }

    @PreDestroy
    public void shutdown() {
        if (client != null) {
            try {
                client.shutdown();
            } catch (Exception ignored) {
                // 关闭失败不影响进程退出
            }
        }
    }

    /** 上传结果：url 用于前端展示，key 用于后续删除/替换 */
    public record UploadResult(String url, String key) {
    }
}
