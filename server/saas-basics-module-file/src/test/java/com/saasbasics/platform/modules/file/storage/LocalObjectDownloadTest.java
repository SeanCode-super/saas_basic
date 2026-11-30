package com.saasbasics.platform.modules.file.storage;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.file.PlatformFileStorageGateway;
import com.saasbasics.platform.modules.file.controller.FileStorageEngineController;
import com.saasbasics.platform.modules.file.dto.FileObjectResponse;
import java.net.URI;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class LocalObjectDownloadTest {
    @TempDir Path root;

    @Test void catalogLinkAndLocalStorageLinkReadExactFileBytes() throws Exception {
        String name = "[周报] 成交+A 100% #1.xlsx";
        String key = "t_1/exports/" + name;
        var storage = new LocalFileClient(root.toString(), null);
        byte[] expected = {3, 9, 17, 21};
        storage.upload(expected, key, "application/octet-stream");
        var row = new FileObjectResponse(7L, 1L, null, 2L, key, name, "xlsx", null, 4L,
                "PRIVATE", "REPORT_EXPORT", 1, "ACTIVE", null, null, null, LocalObjectUrl.DOWNLOAD_PREFIX + key, null);
        assertThat(row.publicUrl()).isEqualTo(storage.getPublicUrl(key)).contains("%5B", "%20", "%2B", "%25", "%23");
        var gateway = mock(PlatformFileStorageGateway.class);
        when(gateway.downloadUserObject(1L, key)).thenReturn(storage.download(key));
        var mvc = MockMvcBuilders.standaloneSetup(new FileStorageEngineController(gateway)).build();
        mvc.perform(get(URI.create(row.publicUrl()))).andExpect(status().isOk())
                .andExpect(content().bytes(expected))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("filename*=")));
        verify(gateway).downloadUserObject(1L, key);
        verifyNoMoreInteractions(gateway);
    }

    @Test void asciiPlusAndLiteralPercentSequencesHaveStableNames() {
        assertThat(LocalObjectUrl.download("t_1/avatars/old-logo.png"))
                .isEqualTo("/api/file/raw-download/t_1/avatars/old-logo.png");
        assertThat(LocalObjectUrl.decodeKey("t_1/my+name")).isEqualTo("t_1/my+name");
        String literal = "t_1/100%20+%2B.txt";
        assertThat(LocalObjectUrl.decodeKey(LocalObjectUrl.encodeKey(literal))).isEqualTo(literal);
        assertThatThrownBy(() -> LocalObjectUrl.decodeKey("t_1/bad%")).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> LocalObjectUrl.decodeKey("t_1/x%2Fy")).isInstanceOf(BizException.class);
    }

    @Test void decodedKeysAlwaysUseExistingTenantAndBusinessReadRules() {
        var gateway = mock(PlatformFileStorageGateway.class);
        var controller = new FileStorageEngineController(gateway);
        for (String key : new String[]{"t_2/文档/example", "t_1/材料/录音", "t_1/材料/证件"}) {
            String code = key.startsWith("t_2/") ? "FILE_CROSS_TENANT_FORBIDDEN" : "FILE_BUSINESS_ACCESS_REQUIRED";
            when(gateway.downloadUserObject(1L, key)).thenThrow(new BizException(code, "无权从通用文件中心读取"));
            var request = new MockHttpServletRequest("GET", LocalObjectUrl.download(key));
            assertThatThrownBy(() -> controller.downloadFile(request)).isInstanceOfSatisfying(BizException.class,
                    error -> assertThat(error.getCode()).isEqualTo(code));
            verify(gateway).downloadUserObject(1L, key);
        }
        verifyNoMoreInteractions(gateway);
    }
}
