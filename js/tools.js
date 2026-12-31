// 工具箱: tools he may use mid-reply. 天气 = Open-Meteo (free, no key, CORS ok).
const WMO = { 0: '晴', 1: '晴间多云', 2: '多云', 3: '阴', 45: '雾', 48: '雾凇', 51: '小毛毛雨', 53: '毛毛雨', 55: '大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '阵雨', 82: '暴雨', 85: '阵雪', 86: '大阵雪', 95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '强雷阵雨伴冰雹' };
export const TOOLS = [['weather', '天气']];
export async function weather(city) {
  const q = String(city || '').trim().replace(/(市|县|区)$/, '') || '北京';
  const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=zh&format=json`)).json();
  const p = g?.results?.[0]; if (!p) throw new Error('没找到这个城市');
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto`;
  const w = await (await fetch(u)).json(); const cu = w.current || {}, d = w.daily || {};
  const days = (d.time || []).map((t, i) => `${['今天', '明天', '后天'][i] || t}${WMO[d.weather_code[i]] || ''} ${Math.round(d.temperature_2m_min[i])}~${Math.round(d.temperature_2m_max[i])}°C 降水概率${d.precipitation_probability_max?.[i] ?? 0}%`).join('；');
  return `${p.name}现在${WMO[cu.weather_code] || ''}，${Math.round(cu.temperature_2m)}°C（体感${Math.round(cu.apparent_temperature)}°C），湿度${cu.relative_humidity_2m}%，风速${Math.round(cu.wind_speed_10m)}km/h。${days}。`;
}
