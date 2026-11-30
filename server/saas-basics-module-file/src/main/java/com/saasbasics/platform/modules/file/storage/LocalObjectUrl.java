package com.saasbasics.platform.modules.file.storage;

import com.saasbasics.platform.common.exception.BizException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.stream.Collectors;
import org.springframework.web.util.UriUtils;

public final class LocalObjectUrl {
    public static final String DOWNLOAD_PREFIX = "/api/file/raw-download/";

    private LocalObjectUrl() { }

    public static String download(String objectKey) {
        return DOWNLOAD_PREFIX + encodeKey(objectKey);
    }

    static String encodeKey(String objectKey) {
        return Arrays.stream(objectKey.split("/", -1))
                .map(segment -> UriUtils.encode(segment, StandardCharsets.UTF_8))
                .collect(Collectors.joining("/"));
    }

    public static String decodeKey(String rawPath) {
        try {
            return Arrays.stream(rawPath.split("/", -1)).map(segment -> {
                String decoded = UriUtils.decode(segment, StandardCharsets.UTF_8);
                if (decoded.isEmpty() || decoded.contains("/") || decoded.contains("\\")
                        || decoded.equals(".") || decoded.equals("..")) {
                    throw new IllegalArgumentException("Invalid path segment");
                }
                return decoded;
            }).collect(Collectors.joining("/"));
        } catch (IllegalArgumentException invalid) {
            throw new BizException("FILE_INVALID_PATH", "文件地址无效，请从文件中心重新打开");
        }
    }
}
