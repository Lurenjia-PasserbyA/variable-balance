import type { Settings } from '../types';

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" aria-label={`${count} 星`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < count ? 'star on' : 'star'}>
          ★
        </span>
      ))}
    </span>
  );
}

export function SettingsControls({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}) {
  return (
    <div className="settings-grid">
      <label className="setting-row">
        <span>
          <strong>鼠标灵敏度</strong>
          <small>第一人称与拖动视角的转动速度</small>
        </span>
        <span className="range-wrap">
          <input
            type="range"
            min="0.4"
            max="2.4"
            step="0.1"
            value={settings.sensitivity}
            onChange={(e) => onChange({ sensitivity: Number(e.target.value) })}
          />
          <b>{settings.sensitivity.toFixed(1)}×</b>
        </span>
      </label>
      <label className="setting-row">
        <span>
          <strong>视野 FOV</strong>
          <small>晕 3D 时建议调低并开启“减少动效”</small>
        </span>
        <span className="range-wrap">
          <input
            type="range"
            min="60"
            max="95"
            step="1"
            value={settings.fov}
            onChange={(e) => onChange({ fov: Number(e.target.value) })}
          />
          <b>{settings.fov}°</b>
        </span>
      </label>
      <label className="setting-check">
        <input type="checkbox" checked={settings.auxiliary} onChange={(e) => onChange({ auxiliary: e.target.checked })} />
        <span>
          <strong>辅助操作模式</strong>
          <small>固定在 4 个站点，按 1–4 或按钮切换，无需连续行走</small>
        </span>
      </label>
      <label className="setting-check">
        <input type="checkbox" checked={settings.reduceMotion} onChange={(e) => onChange({ reduceMotion: e.target.checked })} />
        <span>
          <strong>减少动效</strong>
          <small>关闭镜头晃动、加快天平倾斜并降低界面动画</small>
        </span>
      </label>
      <label className="setting-check">
        <input type="checkbox" checked={settings.lowGraphics} onChange={(e) => onChange({ lowGraphics: e.target.checked })} />
        <span>
          <strong>低画质模式</strong>
          <small>关闭阴影、降低像素比，适合低端设备</small>
        </span>
      </label>
      <label className="setting-check">
        <input type="checkbox" checked={settings.invertY} onChange={(e) => onChange({ invertY: e.target.checked })} />
        <span>
          <strong>反转 Y 轴</strong>
          <small>向上移动鼠标时视角向下</small>
        </span>
      </label>
    </div>
  );
}