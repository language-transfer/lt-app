#include <jni.h>
#include <string.h>
#include <libavformat/avformat.h>
#include <libavcodec/avcodec.h>
#include <libswresample/swresample.h>
#include <libavutil/mem.h>

#define RATE 16000
#define MAX_SAMPLES (RATE * 3600)
typedef struct {
    SwrContext *swr;
    float *samples;
    int count, capacity;
} Pcm;

static int convert(Pcm *p, AVFrame *frame) {
    if (!p->swr) {
        if (!frame) return 0;
        AVChannelLayout mono = AV_CHANNEL_LAYOUT_MONO;
        if (swr_alloc_set_opts2(&p->swr, &mono, AV_SAMPLE_FMT_FLT, RATE,
            &frame->ch_layout, frame->format, frame->sample_rate, 0, NULL) < 0 ||
            swr_init(p->swr) < 0) return -1;
    }
    int n = frame ? frame->nb_samples : 0;
    int room = swr_get_out_samples(p->swr,n);
    if (room < 0 || room > MAX_SAMPLES - p->count) return -1;
    if (p->capacity < p->count + room) {
        p->capacity = FFMIN(MAX_SAMPLES, p->count + room + RATE * 60);
        float *tmp = av_realloc_array(p->samples,p->capacity,sizeof(float));
        if (!tmp) return -1;
        p->samples = tmp;
    }
    if (!room) return 0;
    uint8_t *dst = (uint8_t *)(p->samples + p->count);
    int got = swr_convert(p->swr, &dst, room,
        frame ? (const uint8_t **)frame->extended_data : NULL, n);
    if (got >= 0) p->count += got;
    return got;
}

JNIEXPORT jfloatArray JNICALL
Java_com_doublesymmetry_trackplayer_service_LessonFFmpeg_decode(JNIEnv *env, jobject self, jstring path) {
    jfloatArray result = NULL;
    jmethodID progress = (*env)->GetMethodID(env, (*env)->GetObjectClass(env,self), "progress","(I)V");
    if (!progress) return NULL;
    jmethodID chunk = (*env)->GetMethodID(env, (*env)->GetObjectClass(env,self), "chunk","([F)V");
    if (!chunk) return NULL;
    int sent_samples=0, block=10*RATE;
    const char *file = (*env)->GetStringUTFChars(env,path,NULL);
    if (!file) return NULL;
    AVFormatContext *fmt = NULL;
    AVCodecContext *decoder = NULL;
    AVPacket *packet = av_packet_alloc();
    AVFrame *frame = av_frame_alloc();
    Pcm pcm = {0};
    if (!packet || !frame || file[0] != '/' ||
        avformat_open_input(&fmt,file,av_find_input_format("mov"),NULL)<0 ||
        avformat_find_stream_info(fmt,NULL)<0) goto done;
    const AVCodec *codec = NULL;
    int stream = av_find_best_stream(fmt,AVMEDIA_TYPE_AUDIO,-1,-1,&codec,0);
    if (stream < 0 || !codec || (codec->id != AV_CODEC_ID_AAC && codec->id != AV_CODEC_ID_MP3)) goto done;
    decoder = avcodec_alloc_context3(codec);
    if (!decoder || avcodec_parameters_to_context(decoder,fmt->streams[stream]->codecpar)<0 ||
        avcodec_open2(decoder,codec,NULL)<0) goto done;
    for (unsigned i=0;;i++) {
        if (!(i % 32)) {
            int percent = fmt->duration > 0 ? FFMIN(99, (int64_t)(sent_samples+pcm.count)*100*AV_TIME_BASE/RATE/fmt->duration) : -1;
            (*env)->CallVoidMethod(env,self,progress,percent);
            if ((*env)->ExceptionCheck(env)) goto done;
        }
        int status = av_read_frame(fmt,packet);
        if (status < 0 && status != AVERROR_EOF) goto done;
        if (status >= 0 && packet->stream_index != stream) {
            av_packet_unref(packet);
            continue;
        }
        int sent = avcodec_send_packet(decoder,status<0 ? NULL : packet);
        av_packet_unref(packet);
        if (sent < 0) goto done;
        int r;
        while ((r=avcodec_receive_frame(decoder,frame)) >= 0) {
            if (convert(&pcm,frame)<0) goto done;
            av_frame_unref(frame);
            if (pcm.count > MAX_SAMPLES-sent_samples) goto done;
            // Keep one sample of lookahead so the last block always carries EOF.
            while (pcm.count > block) {
                jfloatArray part=(*env)->NewFloatArray(env,block);
                if (!part) goto done;
                (*env)->SetFloatArrayRegion(env,part,0,block,pcm.samples);
                if ((*env)->ExceptionCheck(env)) goto done;
                (*env)->CallVoidMethod(env,self,chunk,part);
                (*env)->DeleteLocalRef(env,part);
                if ((*env)->ExceptionCheck(env)) goto done;
                pcm.count-=block;
                memmove(pcm.samples,pcm.samples+block,pcm.count*sizeof(float));
                sent_samples+=block;
                block=9*RATE;
            }
        }
        if (r != AVERROR(EAGAIN) && r != AVERROR_EOF) goto done;
        if (status < 0) break;
    }
    int rest;
    do { rest = convert(&pcm,NULL); } while (rest > 0);
    if (rest < 0 || !pcm.count) goto done;
    result=(*env)->NewFloatArray(env,pcm.count);
    if (result) (*env)->SetFloatArrayRegion(env,result,0,pcm.count,pcm.samples);
done:
    av_free(pcm.samples);
    swr_free(&pcm.swr);
    av_frame_free(&frame);
    av_packet_free(&packet);
    avcodec_free_context(&decoder);
    avformat_close_input(&fmt);
    (*env)->ReleaseStringUTFChars(env,path,file);
    return result;
}
