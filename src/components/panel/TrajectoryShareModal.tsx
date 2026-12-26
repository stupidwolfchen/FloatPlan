import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  EyeOff,
  Monitor,
  Share2,
  Smartphone,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { loadAppearancePrefs, resolveActivePetVariant, resolvePetCustomName } from '../../lib/appearance';
import { useDialogFocusTrap } from '../../lib/useDialogFocusTrap';
import {
  buildSocialCaption,
  canvasToPngBlob,
  getShareLayout,
  renderTrajectoryShareCard,
  SHARE_CARD_LAYOUTS,
  SHARE_CARD_THEMES,
  type ShareCaptionStyle,
  type ShareCardLayout,
  type ShareCardThemeId,
  type TrajectoryShareData,
} from '../../lib/trajectoryShareCard';

interface TrajectoryShareModalProps {
  data: TrajectoryShareData;
  exiting?: boolean;
  onClose: () => void;
}

const CAPTION_TABS: Array<{ id: ShareCaptionStyle; labelZh: string; labelEn: string }> = [
  { id: 'moments', labelZh: '朋友圈 / 即刻', labelEn: 'Moments' },
  { id: 'xiaohongshu', labelZh: '小红书', labelEn: 'RedNote' },
  { id: 'minimal', labelZh: '极简留白', labelEn: 'Minimal' },
];

export const TrajectoryShareModal: React.FC<TrajectoryShareModalProps> = ({ data, exiting = false, onClose }) => {
  const isZh = data.locale === 'zh-CN';
  const [layout, setLayout] = useState<ShareCardLayout>('mobile');
  const [theme, setTheme] = useState<ShareCardThemeId>('warm-paper');
  const [hideTaskTitles, setHideTaskTitles] = useState(false);
  const [showBrandColophon, setShowBrandColophon] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fp_share_brand_colophon') !== '0';
    } catch {
      return true;
    }
  });
  const [captionStyle, setCaptionStyle] = useState<ShareCaptionStyle>('moments');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [savingImage, setSavingImage] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const copyCaptionTimerRef = useRef<number | null>(null);

  const activeLayoutSpec = useMemo(() => getShareLayout(layout), [layout]);
  const petPosterMeta = useMemo(() => {
    const prefs = loadAppearancePrefs();
    if (prefs.petMode === 'off') return { petVariant: undefined, petName: undefined };
    const activeVar = resolveActivePetVariant(prefs);
    return {
      petVariant: activeVar,
      petName: resolvePetCustomName(prefs, activeVar) || undefined,
    };
  }, []);

  const captionText = useMemo(
    () => buildSocialCaption(data, captionStyle, hideTaskTitles),
    [data, captionStyle, hideTaskTitles],
  );

  // Render live high-DPI poster preview using Blob ObjectURL (zero Base64 string allocation)
  const previewObjectUrlRef = useRef<string | null>(null);
  const previewSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const renderPreview = () => {
      if (cancelled) return;
      const seq = ++previewSeqRef.current;
      const canvas = renderTrajectoryShareCard(data, {
        theme,
        hideTaskTitles,
        layout,
        showBrandColophon,
        petVariant: petPosterMeta.petVariant,
        petName: petPosterMeta.petName,
      });
      if (typeof canvas.toBlob === 'function' && typeof URL.createObjectURL === 'function') {
        canvas.toBlob((blob) => {
          if (cancelled || !blob || seq !== previewSeqRef.current) return;
          const nextUrl = URL.createObjectURL(blob);
          const prevUrl = previewObjectUrlRef.current;
          previewObjectUrlRef.current = nextUrl;
          setPreviewUrl(nextUrl);
          if (prevUrl) URL.revokeObjectURL(prevUrl);
        }, 'image/png');
      } else {
        setPreviewUrl(canvas.toDataURL('image/png'));
      }
    };
    renderPreview();
    if (typeof document !== 'undefined' && document.fonts?.ready && document.fonts.status !== 'loaded') {
      void document.fonts.ready.then(renderPreview);
    }
    return () => {
      cancelled = true;
    };
  }, [data, theme, hideTaskTitles, layout, showBrandColophon]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (copyCaptionTimerRef.current) window.clearTimeout(copyCaptionTimerRef.current);
    };
  }, []);

  useDialogFocusTrap(!exiting, dialogRef, onClose);

  const handleSaveImage = async () => {
    if (savingImage) return;
    setSavingImage(true);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      const canvas = renderTrajectoryShareCard(data, {
        theme,
        hideTaskTitles,
        layout,
        showBrandColophon,
        petVariant: petPosterMeta.petVariant,
        petName: petPosterMeta.petName,
      });
      const blob = await canvasToPngBlob(canvas);
      const layoutTag = isZh
        ? layout === 'desktop'
          ? '电脑端'
          : '手机端'
        : layout;
      const fileName = isZh
        ? `微澜待办回声-${data.rangeDays}天-${layoutTag}-${data.logicalToday}.png`
        : `FloatingTodo-Echo-${data.rangeDays}d-${layoutTag}-${data.logicalToday}.png`;
      const saved = await api.saveShareImage(blob, fileName);
      if (saved) {
        setSaveFeedback({ kind: 'success', text: isZh ? '已保存图片' : 'Saved PNG' });
        saveTimerRef.current = window.setTimeout(() => setSaveFeedback(null), 2200);
      }
    } catch {
      setSaveFeedback({ kind: 'error', text: isZh ? '保存失败' : 'Save Failed' });
      saveTimerRef.current = window.setTimeout(() => setSaveFeedback(null), 2600);
    } finally {
      setSavingImage(false);
    }
  };

  const handleCopyCaption = async () => {
    if (copyCaptionTimerRef.current) window.clearTimeout(copyCaptionTimerRef.current);
    try {
      await navigator.clipboard.writeText(captionText);
      setCopiedCaption(true);
      copyCaptionTimerRef.current = window.setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const portalHost = typeof document !== 'undefined' ? document.getElementById('fp-main-panel-card') : null;
  const overlayPositionClass = portalHost ? 'absolute inset-0' : 'fixed inset-0';

  const modalNode = (
    <div
      className={`${overlayPositionClass} z-50 flex items-center justify-center p-2.5 ${
        exiting ? 'fp-backdrop-exit' : 'fp-backdrop-enter'
      }`}
      style={{
        backgroundColor: 'rgba(10, 14, 16, 0.42)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '轨迹图文分享' : 'Share Trajectory Card'}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`w-full ${layout === 'desktop' ? 'max-w-[440px]' : 'max-w-[392px]'} max-h-full rounded-2xl fp-bezel-surface flex flex-col overflow-hidden shadow-2xl focus:outline-none ${
          exiting ? 'fp-modal-exit' : 'fp-surface-enter'
        } transition-[max-width] duration-200 ease-surface-enter`}
        style={{
          backgroundColor: 'var(--fp-panel-solid, var(--fp-card))',
          color: 'var(--fp-text)',
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between px-3.5 py-2.5 shrink-0"
          style={{ borderBottom: '1px solid var(--fp-border)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Share2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
            <span className="text-[12.5px] font-semibold truncate">
              {isZh ? '微澜回声 · 图文分享' : 'Ripple Echo · Visual Share'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg transition-colors hover:opacity-80"
            style={{ color: 'var(--fp-text-3)', backgroundColor: 'var(--fp-card-subtle)' }}
            aria-label={isZh ? '关闭' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto fp-scroll fp-scroll-shadow p-3 space-y-2.5">
          {/* Device Format Switcher (Mobile 3:4 vs Desktop 16:9) */}
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            {SHARE_CARD_LAYOUTS.map((item) => {
              const active = layout === item.id;
              const Icon = item.id === 'mobile' ? Smartphone : Monitor;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLayout(item.id)}
                  className="flex flex-col items-center justify-center rounded-lg px-2 py-1.5 transition-[background-color,border-color,color,opacity]"
                  style={{
                    backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                    border: `1px solid ${active ? 'var(--fp-accent-border)' : 'transparent'}`,
                    color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                    boxShadow: active ? '0 1px 3px rgba(0, 0, 0, 0.06)' : 'none',
                  }}
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold leading-tight">
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{isZh ? item.labelZh : item.labelEn}</span>
                  </span>
                  <span
                    className="text-[9.5px] mt-0.5 leading-tight truncate max-w-full"
                    style={{ color: active ? 'var(--fp-text-2)' : 'var(--fp-text-3)' }}
                  >
                    {isZh ? item.hintZh : item.hintEn}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Style Picker + Privacy Toggle */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1">
              {SHARE_CARD_THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-[background-color,border-color,color,opacity]"
                    style={{
                      backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                      border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                      color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: t.swatch,
                        border: `1.5px solid ${t.swatchAccent}`,
                      }}
                    />
                    <span>{isZh ? t.nameZh : t.nameEn}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setShowBrandColophon((v) => {
                    const next = !v;
                    try {
                      localStorage.setItem('fp_share_brand_colophon', next ? '1' : '0');
                    } catch {
                      // ignore storage errors
                    }
                    return next;
                  })
                }
                aria-pressed={showBrandColophon}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-[background-color,border-color,color,opacity]"
                style={{
                  backgroundColor: showBrandColophon ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                  border: `1px solid ${showBrandColophon ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                  color: showBrandColophon ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                }}
                title={
                  isZh
                    ? '底部极简「微澜待办 · Floating Todo」落款（默认温和开启，可一键关闭）'
                    : 'Minimal bottom "Floating Todo" colophon (on by default, 1-click toggle)'
                }
              >
                <Tag className="w-3 h-3" />
                <span>{isZh ? '品牌落款' : 'Colophon'}</span>
              </button>

              <button
                type="button"
                onClick={() => setHideTaskTitles((v) => !v)}
                aria-pressed={hideTaskTitles}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-[background-color,border-color,color,opacity]"
                style={{
                  backgroundColor: hideTaskTitles ? 'var(--fp-emerald-soft)' : 'var(--fp-card-subtle)',
                  border: `1px solid ${hideTaskTitles ? 'var(--fp-emerald-border)' : 'var(--fp-border)'}`,
                  color: hideTaskTitles ? 'var(--fp-emerald)' : 'var(--fp-text-3)',
                }}
                title={
                  isZh
                    ? '隐藏具体任务标题，仅展示专注时长与节律，保护工作隐私'
                    : 'Hide specific task titles to protect work privacy'
                }
              >
                <EyeOff className="w-3 h-3" />
                <span>{isZh ? '隐藏任务名' : 'Private'}</span>
              </button>
            </div>
          </div>

          {/* Live Share Card Preview */}
          <div
            className="rounded-xl p-2 flex items-center justify-center"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={isZh ? '微澜回声分享卡片预览' : 'Ripple Echo share card preview'}
                className={`w-full ${layout === 'desktop' ? 'max-w-full' : 'max-w-[272px]'} rounded-xl shadow-md block select-none`}
                style={{ aspectRatio: activeLayoutSpec.aspectRatio }}
              />
            ) : (
              <div
                className={`w-full ${layout === 'desktop' ? 'max-w-full' : 'max-w-[272px]'} rounded-xl flex items-center justify-center text-[11px]`}
                style={{ aspectRatio: activeLayoutSpec.aspectRatio, color: 'var(--fp-text-3)' }}
              >
                {isZh ? '正在生成分享图…' : 'Rendering card…'}
              </div>
            )}
          </div>

          {/* Image Action Row */}
          <div className="grid grid-cols-1">
            <button
              type="button"
              onClick={() => void handleSaveImage()}
              disabled={savingImage}
              className="min-w-0 inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11.5px] leading-none font-semibold whitespace-nowrap overflow-hidden transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{
                backgroundColor:
                  saveFeedback?.kind === 'error'
                    ? 'var(--fp-rose)'
                    : saveFeedback?.kind === 'success'
                      ? 'var(--fp-emerald)'
                      : 'var(--fp-accent)',
                color:
                  saveFeedback?.kind === 'error'
                    ? '#ffffff'
                    : saveFeedback?.kind === 'success'
                      ? 'var(--fp-on-emerald)'
                      : 'var(--fp-on-accent)',
              }}
            >
              {saveFeedback?.kind === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : saveFeedback?.kind === 'success' ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {saveFeedback?.text ?? (isZh ? '保存分享图' : 'Save PNG')}
              </span>
            </button>
          </div>

          {/* Matching Social Copy Card */}
          <div
            className="rounded-xl p-2.5 space-y-2"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--fp-text)' }}>
                <Sparkles className="w-3 h-3" style={{ color: 'var(--fp-accent)' }} />
                <span>{isZh ? '配套情绪配文' : 'Ready-to-Post Caption'}</span>
              </div>
              <div className="flex items-center gap-1">
                {CAPTION_TABS.map((tab) => {
                  const active = captionStyle === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCaptionStyle(tab.id)}
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                        color: active ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                        border: active ? '1px solid var(--fp-accent-border)' : '1px solid transparent',
                      }}
                    >
                      {isZh ? tab.labelZh : tab.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="rounded-lg p-2 text-[10.5px] leading-relaxed whitespace-pre-wrap select-text max-h-[116px] overflow-y-auto fp-scroll"
              style={{
                backgroundColor: 'var(--fp-card)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
            >
              {captionText}
            </div>

            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: copiedCaption ? 'var(--fp-emerald-soft)' : 'var(--fp-accent-soft)',
                border: `1px solid ${copiedCaption ? 'var(--fp-emerald-border)' : 'var(--fp-accent-border)'}`,
                color: copiedCaption ? 'var(--fp-emerald)' : 'var(--fp-accent)',
              }}
            >
              {copiedCaption ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>
                {copiedCaption
                  ? isZh
                    ? '已复制配文，去发一条吧'
                    : 'Caption Copied'
                  : isZh
                    ? '一键复制配文'
                    : 'Copy Caption'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return portalHost ? createPortal(modalNode, portalHost) : modalNode;
};
