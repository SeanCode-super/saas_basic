package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.DynamicTest.dynamicTest;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.WorkspaceAiMeter.Ticket;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReVisitRecordingMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTranscriptionContext.Vocabulary;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import java.util.function.IntSupplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;

/** Only an ephemeral loopback receiver can be contacted. Set TIANSHU_TEST_FFMPEG to an absolute
 * local executable for real container, duration and worker tests. No installed binary is assumed. */
class RealEstateAudioPolicyTest {
    private static final String ROOT = "saas.real-estate.asr.";
    private static final String REGION = "saas.real-estate.inference.region";
    private static final String SPACE = "ws-qa-personal-457";
    private static final long TENANT = 19L;
    private static final String ORDERED = """
            {"segments":[{"start":0.1,"end":0.4,"text":"甲"},{"start":0.75,"end":1.1,"text":"乙"}]}
            """;
    private static final String REVERSED = """
            {"segments":[{"start":0.75,"end":0.9,"text":"乙"},{"start":0.1,"end":0.4,"text":"甲"}]}
            """;
    @TempDir Path directory;

    private static void fails(String code, Runnable operation) {
        assertThatThrownBy(operation::run).isInstanceOfSatisfying(BizException.class,
                error -> assertThat(error.getCode()).isEqualTo(code));
    }

    private static final class Fixture implements AutoCloseable {
        final MockEnvironment env = new MockEnvironment().withProperty(REGION,"qa")
                .withProperty(ROOT+"region","qa").withProperty(ROOT+"memo.model","qa-asr")
                .withProperty(ROOT+"long.model","qa-asr").withProperty(ROOT+"memo.workspaces","ws-other, "+SPACE)
                .withProperty(ROOT+"long.workspaces",SPACE);
        final ReUsageMapper spaces = mock(ReUsageMapper.class);
        final List<String> requests = new CopyOnWriteArrayList<>();
        final HttpServer local;
        final RealEstateTranscriptionGateway gateway;
        final RealEstateAudioPolicy policy;

        Fixture(String response) throws IOException {
            local = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            local.createContext("/asr", exchange -> {
                try (exchange) {
                    requests.add(Objects.toString(exchange.getRequestHeaders().getFirst("X-Request-Id"),""));
                    exchange.getRequestBody().transferTo(java.io.OutputStream.nullOutputStream());
                    byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(200, bytes.length);
                    exchange.getResponseBody().write(bytes);
                }
            });
            local.start();
            gateway = new RealEstateTranscriptionGateway("http://127.0.0.1:" + local.getAddress().getPort() + "/asr",
                    "qa-asr", "loopback-fixture", new ObjectMapper());
            when(spaces.space(TENANT,false)).thenReturn(new ReUsageMapper.Space(SPACE,"PERSONAL",1,0));
            policy = new RealEstateAudioPolicy(env,spaces,gateway);
        }

        @Override public void close() { local.stop(0); }
    }

    @Test
    void shortMemoRequiresTheRightTenantPublicWorkspaceRegionSceneAndConfiguredModel() throws Exception {
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"advisor",31L); var f = new Fixture(ORDERED)) {
            assertThat(f.policy.allows(TENANT,"memo")).isTrue();
            assertThat(f.policy.allows(TENANT,"other")).isFalse();
            assertThat(f.policy.allows(TENANT+1,"memo")).isFalse();
            fails("ASR_NOT_APPROVED", () -> f.policy.verify(TENANT+1,new byte[12],1));
            for (String key : List.of(REGION, ROOT+"region", ROOT+"memo.model", ROOT+"memo.workspaces")) {
                String approved = f.env.getRequiredProperty(key);
                for (String wrong : List.of("","other","19",SPACE+"0")) {
                    f.env.setProperty(key,wrong);
                    assertThat(f.policy.allows(TENANT,"memo")).as(key).isFalse();
                }
                f.env.setProperty(key,approved);
            }
            var disabled = new RealEstateTranscriptionGateway("","qa-asr","",new ObjectMapper());
            assertThat(new RealEstateAudioPolicy(f.env,f.spaces,disabled).allows(TENANT,"memo")).isFalse();
            when(f.spaces.space(TENANT,false)).thenReturn(null);
            assertThat(f.policy.allows(TENANT,"memo")).isFalse();
            assertThat(f.requests).isEmpty();
        }
    }

    @ParameterizedTest
    @ValueSource(strings={"", "ffmpeg", "./ffmpeg", "directory", "missing"})
    void noImplicitDecoderOrPathLookup(String input) throws Exception {
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"advisor",31L); var f = new Fixture(ORDERED)) {
            f.env.setProperty(ROOT+"decoder",switch(input) {
                case "directory" -> directory.toString();
                case "missing" -> directory.resolve("no-such-decoder").toString();
                default -> input;
            });
            assertThat(f.policy.allows(TENANT,"long")).isFalse();
            assertThat(f.policy.allows(TENANT,"memo")).isTrue();
            fails("ASR_NOT_APPROVED", () -> f.policy.verify(TENANT,new byte[12],1));
            assertThat(f.requests).isEmpty();
        }
    }

    @Test
    void compareFractionalStartsBeforeRoundingBothToZero() throws Exception {
        try (var f = new Fixture(REVERSED)) {
            fails("ASR_SEGMENTS_INVALID", () -> f.gateway.transcribe(new byte[12],"audio/wav",2));
            assertThat(f.requests).hasSize(1);
        }
        try (var f = new Fixture(ORDERED)) {
            var segments = f.gateway.transcribe(new byte[12],"audio/wav",2);
            assertThat(segments).hasSize(2);
            assertThat(segments.getFirst().startSec()).isZero();
            assertThat(segments.getLast().startSec()).isZero();
            assertThat(segments.getLast().endSec()).isEqualTo(2);
        }
    }

    private static final class Worker {
        final ReVisitRecordingMapper queue = mock(ReVisitRecordingMapper.class);
        final RealEstateRecordingMedia media = mock(RealEstateRecordingMedia.class);
        final RealEstateVisitRecordingService records = mock(RealEstateVisitRecordingService.class);
        final RealEstateUsage usage = mock(RealEstateUsage.class);
        final Ticket ticket = new Ticket(TENANT,31L,"test-job","test-attempt");
        final RealEstateTranscriptionWorker worker;
        final ReVisitRecordingEntity job = new ReVisitRecordingEntity();

        Worker(Fixture fixture, byte[] clip, int declared) {
            job.setTenantId(TENANT); job.setRecorderUserId(31L); job.setId(225L);
            job.setConsentWithdrawn(0); job.setConsentConfirmed(1);
            job.setTranscriptionStatus("TRANSCRIBING");
            job.setAudioMime(RealEstateRecordingMedia.detectMime(clip));
            job.setDurationSeconds(declared);
            job.setAudioDigest(RealEstateRecordingMedia.digest(clip));
            when(queue.claim(eq(TENANT),eq(225L),anyString())).thenAnswer(call -> {
                job.setAttemptToken(call.getArgument(2));
                return 1;
            });
            when(queue.selectById(225L)).thenReturn(job);
            when(queue.finish(eq(TENANT),eq(225L),anyString(),anyString(),anyString(),nullable(String.class))).thenReturn(1);
            when(media.read(job)).thenReturn(clip);
            when(records.enabled(TENANT)).thenReturn(true);
            when(records.write(any())).thenReturn("validated");
            var context = mock(RealEstateTranscriptionContext.class);
            when(context.authorize(eq(job),anyBoolean())).thenReturn(Vocabulary.EMPTY);
            when(usage.reserve(eq(TENANT),eq(31L),eq("LONG"),eq("visit-recording-225"),eq(declared),anyString()))
                    .thenReturn(ticket);
            doAnswer(call -> call.<IntSupplier>getArgument(2).getAsInt())
                    .when(usage).completeRecording(eq(ticket),eq("qa-asr"),any());
            worker = new RealEstateTranscriptionWorker(queue,fixture.gateway,media,records,
                    (tenant,app,revision) -> tenant==TENANT && "real_estate".equals(app) && revision==1,context);
            ReflectionTestUtils.setField(worker,"audioPolicy",fixture.policy);
            ReflectionTestUtils.setField(worker,"usage",usage);
        }

        void assertFailure() {
            verify(queue).finish(eq(TENANT),eq(225L),anyString(),eq("FAILED"),eq("[]"),anyString());
            verify(records,never()).write(any());
        }
    }

    @Test
    void unapprovedWorkerNeverRetrievesAudioReservesQuotaOrCallsReceiver() throws Exception {
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"worker",0L); var f = new Fixture(ORDERED)) {
            f.env.setProperty(ROOT+"long.workspaces","");
            var w = new Worker(f,"RIFF1234WAVE".getBytes(StandardCharsets.US_ASCII),1);
            w.worker.process(w.job);
            w.assertFailure();
            verifyNoInteractions(w.media,w.usage);
            assertThat(f.requests).isEmpty();
        }
    }

    private byte[] synthesize(Path binary, String name, String seconds, String source, String... codec) throws Exception {
        Path file = directory.resolve(name);
        var args = new ArrayList<>(List.of(binary.toString(),"-nostdin","-loglevel","error","-threads","1",
                "-f","lavfi","-i",source,"-t",seconds,"-map_metadata","-1"));
        args.addAll(List.of(codec));
        args.add(file.toString());
        var builder = new ProcessBuilder(args).inheritIO();
        builder.environment().clear();
        var encoder = builder.start();
        try {
            assertThat(encoder.waitFor(30,TimeUnit.SECONDS)).as("synthesize %s",name).isTrue();
            assertThat(encoder.exitValue()).as("encode %s",name).isZero();
        } finally { encoder.destroyForcibly(); }
        return Files.readAllBytes(file);
    }

    private static final String TONE = "sine=frequency=440:sample_rate=16000";
    private static final String SILENCE = "anullsrc=channel_layout=mono:sample_rate=1000";

    @TestFactory
    Stream<DynamicTest> controlledAudio() {
        String value = System.getenv("TIANSHU_TEST_FFMPEG");
        if (value == null || value.isBlank()) {
            return Stream.of(dynamicTest("no configured decoder: reject an otherwise approved route", () -> {
                try (var scope = TenantAccessContextHolder.openTenant(TENANT,"advisor",31L); var f = new Fixture(ORDERED)) {
                    assertThat(f.env.getProperty(ROOT+"decoder")).isNull();
                    fails("ASR_NOT_APPROVED", () -> f.policy.verify(TENANT,"RIFF1234WAVE".getBytes(StandardCharsets.US_ASCII),1));
                    assertThat(f.requests).isEmpty();
                }
            }));
        }
        Path ffmpeg = Path.of(value);
        assertThat(ffmpeg.isAbsolute() && Files.isRegularFile(ffmpeg) && Files.isExecutable(ffmpeg))
                .as("TIANSHU_TEST_FFMPEG must designate an absolute executable").isTrue();
        return Stream.of(
                dynamicTest("canonical WAV", () -> {
                    byte[] wav = synthesize(ffmpeg,"short.wav","1.25",TONE,"-c:a","pcm_s16le","-fflags","+bitexact","-flags:a","+bitexact");
                    assertThat(AdvisorMemoReview.seconds(wav)).isEqualTo(2);
                    verifyDuration(ffmpeg,wav,"audio/wav");
                }),
                dynamicTest("Opus in WebM", () -> verifyDuration(ffmpeg,
                        synthesize(ffmpeg,"short.webm","1.25",TONE,"-c:a","libopus"),"audio/webm")),
                dynamicTest("AAC in MP4", () -> verifyDuration(ffmpeg,
                        synthesize(ffmpeg,"short.mp4","1.25",TONE,"-c:a","aac","-movflags","+faststart"),"audio/mp4")),
                dynamicTest("7200s of silence", () -> {
                    byte[] clip = synthesize(ffmpeg,"limit.wav","7200",SILENCE,"-c:a","pcm_u8");
                    assertThat(RealEstateAudioPolicy.seconds(ffmpeg,clip)).isEqualTo(7200);
                }),
                dynamicTest("7200.1s under upload byte limit", () -> {
                    byte[] clip = synthesize(ffmpeg,"over.wav","7200.1",SILENCE,"-c:a","pcm_u8");
                    assertThat(clip.length).isLessThan(RealEstateRecordingMedia.MAX_BYTES);
                    fails("INVALID_AUDIO",() -> RealEstateAudioPolicy.seconds(ffmpeg,clip));
                }),
                dynamicTest("damaged and misdeclared media never dispatched", () -> blockBadMedia(ffmpeg)),
                dynamicTest("authorization changes before dispatch", () -> checkDispatch(ffmpeg,false)),
                dynamicTest("out of order receipt fails without publishing", () -> checkDispatch(ffmpeg,true)),
                dynamicTest("approved duration and attempt reach loopback and manual review", () -> acceptValid(ffmpeg))
        );
    }

    private static void verifyDuration(Path ffmpeg, byte[] bytes, String mime) throws Exception {
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"advisor",31L); var f = new Fixture(ORDERED)) {
            f.env.setProperty(ROOT+"decoder",ffmpeg.toString());
            assertThat(RealEstateRecordingMedia.detectMime(bytes)).isEqualTo(mime);
            assertThat(f.policy.allows(TENANT,"long")).isTrue();
            f.policy.verify(TENANT,bytes,2);
            fails("INVALID_AUDIO_DURATION",() -> f.policy.verify(TENANT,bytes,1));
            fails("INVALID_AUDIO_DURATION",() -> f.policy.verify(TENANT,bytes,3));
            assertThat(f.requests).isEmpty();
        }
    }

    private void blockBadMedia(Path ffmpeg) throws Exception {
        byte[] valid = synthesize(ffmpeg,"bad.webm","1.25",TONE,"-c:a","libopus");
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"worker",0L); var f = new Fixture(ORDERED)) {
            f.env.setProperty(ROOT+"decoder",ffmpeg.toString());
            for (byte[] clip : List.of(Arrays.copyOf(valid,32),valid.clone())) {
                var w = new Worker(f,clip,1);
                w.worker.process(w.job);
                w.assertFailure();
                verify(w.media).read(w.job);
                verifyNoInteractions(w.usage);
                assertThat(clip).containsOnly((byte)0);
            }
            f.env.setProperty(ROOT+"region","other");
            var w = new Worker(f,valid,2);
            w.worker.process(w.job);
            w.assertFailure();
            verifyNoInteractions(w.media,w.usage);
            assertThat(f.requests).isEmpty();
        }
    }

    private void checkDispatch(Path ffmpeg, boolean badReceipt) throws Exception {
        byte[] clip = synthesize(ffmpeg,badReceipt?"reverse.wav":"revoke.wav","1.25",TONE,"-c:a","pcm_s16le");
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"worker",0L);
             var f = new Fixture(badReceipt?REVERSED:ORDERED)) {
            f.env.setProperty(ROOT+"decoder",ffmpeg.toString());
            var w = new Worker(f,clip,2);
            if (!badReceipt) {
                when(w.usage.reserve(eq(TENANT),eq(31L),eq("LONG"),eq("visit-recording-225"),eq(2),anyString()))
                        .thenAnswer(call -> {
                            f.env.setProperty(ROOT+"long.workspaces","moved-to-another-space");
                            return w.ticket;
                        });
            }
            w.worker.process(w.job);
            w.assertFailure();
            verify(w.usage).failure(w.ticket);
            verify(w.usage,never()).unknown(any());
            if (badReceipt) {
                verify(w.usage).dispatch(w.ticket);
                assertThat(f.requests).containsExactly(w.ticket.attemptId());
            } else {
                verify(w.usage,never()).dispatch(any());
                assertThat(f.requests).isEmpty();
            }
        }
    }

    private void acceptValid(Path ffmpeg) throws Exception {
        byte[] clip = synthesize(ffmpeg,"valid.webm","1.25",TONE,"-c:a","libopus");
        try (var scope = TenantAccessContextHolder.openTenant(TENANT,"worker",0L); var f = new Fixture(ORDERED)) {
            f.env.setProperty(ROOT+"decoder",ffmpeg.toString());
            var w = new Worker(f,clip,2);
            w.worker.process(w.job);
            verify(w.usage).dispatch(w.ticket);
            verify(w.usage).completeRecording(eq(w.ticket),eq("qa-asr"),any());
            verify(w.queue).finish(eq(TENANT),eq(225L),anyString(),eq("AWAITING_REVIEW"),eq("validated"),isNull());
            assertThat(f.requests).containsExactly(w.ticket.attemptId());
            assertThat(clip).containsOnly((byte)0);
        }
    }
}
