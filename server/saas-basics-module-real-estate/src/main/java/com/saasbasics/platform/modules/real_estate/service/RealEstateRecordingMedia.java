package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.file.PlatformFileStorageGateway;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

@Component
public class RealEstateRecordingMedia {
    static final String FILE_CATEGORY = "RE_VISIT_PROTECTED";
    static final int MAX_BYTES = 24 * 1024 * 1024;
    private final PlatformFileStorageGateway storage;
    private final CredentialVaultService vault;
    private final SecureRandom random = new SecureRandom();

    public RealEstateRecordingMedia(PlatformFileStorageGateway storage, CredentialVaultService vault) {
        this.storage = storage;
        this.vault = vault;
    }

    boolean configured(Long tenantId) { return storage.checkAvailability(tenantId, FILE_CATEGORY).configured(); }

    void save(ReVisitRecordingEntity rec, byte[] bytes) {
        String mime = detectMime(bytes);
        byte[] key = new byte[32];
        byte[] iv = new byte[12];
        random.nextBytes(key);
        random.nextBytes(iv);
        try {
            String sealedKey = vault.encrypt(Base64.getEncoder().encodeToString(key));
            if (!vault.isEncrypted(sealedKey)) throw new BizException("RECORDING_VAULT_REQUIRED", "须启用平台凭据加密后才能保存原声");
            byte[] encrypted = cipher(Cipher.ENCRYPT_MODE, key, iv, rec).doFinal(bytes);
            byte[] envelope = ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
            var file = storage.uploadBytes(rec.getTenantId(), FILE_CATEGORY, "visit-" + rec.getId() + ".bin",
                    "application/octet-stream", envelope);
            rec.setAudioFileRef(file.objectKey());
            rec.setAudioKeyCipher(sealedKey);
            rec.setAudioMime(mime);
            rec.setAudioDigest(digest(bytes));
            if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
                org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                        new org.springframework.transaction.support.TransactionSynchronization() {
                            @Override
                            public void afterCompletion(int status) {
                                if (status == STATUS_ROLLED_BACK) purge(rec);
                            }
                        });
            }
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("无法加密现场录音", e);
        } finally { Arrays.fill(key, (byte)0); }
    }

    byte[] read(ReVisitRecordingEntity rec) {
        if (rec.getAudioKeyCipher() == null || !Integer.valueOf(0).equals(rec.getConsentWithdrawn()))
            throw new BizException("RECORDING_AUDIO_GONE", "本条录音的回放授权已结束");
        byte[] data = storage.downloadObject(rec.getTenantId(), rec.getAudioFileRef());
        byte[] key = Base64.getDecoder().decode(vault.decrypt(rec.getAudioKeyCipher()));
        try {
            return cipher(Cipher.DECRYPT_MODE, key, Arrays.copyOfRange(data, 0, 12), rec)
                    .doFinal(data, 12, data.length - 12);
        } catch (GeneralSecurityException e) {
            throw new BizException("RECORDING_CORRUPT", "录音文件校验失败");
        } finally { Arrays.fill(key, (byte)0); }
    }

    void purge(ReVisitRecordingEntity rec) {
        storage.deleteBusinessObject(rec.getTenantId(), rec.getAudioFileRef(), FILE_CATEGORY);
    }

    static String digest(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
    }

    private static Cipher cipher(int mode, byte[] key, byte[] iv, ReVisitRecordingEntity rec) throws GeneralSecurityException {
        return cipher(mode,key,iv,rec.getTenantId()+"/"+rec.getId());
    }

    static Cipher cipher(int mode, byte[] key, byte[] iv, String context) throws GeneralSecurityException {
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        cipher.updateAAD(context.getBytes(StandardCharsets.UTF_8));
        return cipher;
    }

    static String detectMime(byte[] b) {
        if (b == null || b.length < 12 || b.length > MAX_BYTES) throw new BizException("INVALID_AUDIO", "音频为空或超过 24 MB");
        String signature = new String(b, 0, 12, StandardCharsets.ISO_8859_1);
        if (b[0] == 0x1a && b[1] == 0x45 && b[2] == (byte)0xdf && b[3] == (byte)0xa3) return "audio/webm";
        if (signature.startsWith("OggS")) return "audio/ogg";
        if (signature.startsWith("RIFF") && signature.endsWith("WAVE")) return "audio/wav";
        if (signature.substring(4,8).equals("ftyp")) return "audio/mp4";
        if (signature.startsWith("ID3") || (b[0] == (byte)0xff && (b[1] & 0xe0) == 0xe0)) return "audio/mpeg";
        throw new BizException("INVALID_AUDIO", "请选择 WebM、Ogg、WAV、M4A 或 MP3 音频");
    }

    static String extension(String mime) {
        return switch (mime) { case "audio/mp4" -> "m4a"; case "audio/mpeg" -> "mp3"; default -> mime.substring(6); };
    }
}
