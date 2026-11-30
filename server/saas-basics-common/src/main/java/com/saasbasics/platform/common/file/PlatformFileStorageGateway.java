package com.saasbasics.platform.common.file;

/**
 * Cross-module contract for checking storage source availability and storing uploaded files
 * according to configurable storage engines, upload modes, and business folder routing.
 */
public interface PlatformFileStorageGateway {

    StorageAvailability checkAvailability(Long tenantId, String bizType);

    StoredUploadResult uploadBytes(Long tenantId, String bizType, String originalFilename, String contentType, byte[] content);

    default StoredUploadResult uploadBytes(Long tenantId, String bizType, String originalFilename,
                                           String contentType, byte[] content, String requestKey) {
        if (requestKey != null) throw new UnsupportedOperationException("This storage gateway does not support request keys");
        return uploadBytes(tenantId, bizType, originalFilename, contentType, content);
    }

    byte[] downloadObject(Long tenantId, String objectKey);

    /** A business service has authorized the user and supplies the required object category. */
    default byte[] downloadBusinessObject(Long tenantId,String objectKey,String expectedBizType) {return downloadObject(tenantId,objectKey);}

    /** User-facing reads check whether the originating business must authorize the request. */
    default byte[] downloadUserObject(Long tenantId,String objectKey) { return downloadObject(tenantId,objectKey); }

    /** Removes a service-owned object only after checking the tenant and the expected business category. */
    default void deleteBusinessObject(Long tenantId, String objectKey, String expectedBizType) {
        throw new UnsupportedOperationException("Storage gateway does not implement scoped deletion");
    }

    record StorageAvailability(
            boolean configured,
            String reasonCode,
            String message,
            Long activeStorageId,
            String storageCode,
            String storageName,
            String storageType,
            String uploadMode,
            String basePath,
            String defaultFolder,
            String resolvedTargetDir,
            String resolvedPathPattern
    ) {
    }

    record StoredUploadResult(
            Long fileId,
            Long storageId,
            String storageCode,
            String storageType,
            String uploadMode,
            String targetDir,
            String objectKey,
            String url,
            String fileName,
            Long fileSize,
            String contentType
    ) {
    }
}
