"""
Módulo de Precipitação em Tempo Real (Radar Meteorológico) e Reanálise ERA5-Land
via API oficial do Google Earth Engine (ECMWF/ERA5_LAND/DAILY_AGGR).
"""
import os
import json
import time
import urllib.request
from datetime import datetime, timedelta, timezone

_GEE_INITIALIZED = False
_GEE_INIT_ERROR = None
_GEE_PROJECT_ID = None
_GEE_CLIENT_EMAIL = None

_ERA5_TILE_CACHE = {}   # key -> (expires_at, payload_dict)
_GPM_TILE_CACHE = {}    # key -> (expires_at, payload_dict)
_RADAR_CACHE = {'expires_at': 0, 'payload': None}
_RADAR_TILE_IMG_CACHE = {}  # (path, scheme, z, tx, ty) -> (expires_at, PIL.Image RGBA)
_UNIVERSAL_BLUE_TABLE_CACHE = None
_UNIVERSAL_BLUE_SOURCE = 'calibrated_fallback'

# Tabela calibrada oficial Universal Blue (Esquema 2 do RainViewer) -> (dBZ, R, G, B, A)
# Usada como fallback caso o CSV oficial da RainViewer não responda
UNIVERSAL_BLUE_STOPS = [
    (5,  136, 221, 238, 128),
    (10, 100, 200, 234, 180),
    (15,  50, 180, 228, 220),
    (20,   0, 163, 224, 255),  # #00a3e0ff oficial RainViewer
    (25,   0, 124, 180, 255),
    (30,   0,  85, 136, 255),  # #005588ff oficial RainViewer
    (35, 255, 238,   0, 255),  # #ffee00ff
    (40, 255, 170,   0, 255),  # #ffaa00ff oficial RainViewer
    (45, 230,  85,   0, 255),
    (50, 193,   0,   0, 255),  # #c10000ff oficial RainViewer
    (55, 150,   0,  75, 255),
    (60, 255, 119, 255, 255),  # #ff77ffff oficial RainViewer
    (65, 255, 200, 255, 255),
]


def _get_universal_blue_table():
    """
    Carrega e cacheia a tabela oficial dBZ -> RGBA do esquema 'Universal Blue' (Scheme 2)
    diretamente do CSV oficial da RainViewer, preservando também o canal Alpha (transparência).
    """
    global _UNIVERSAL_BLUE_TABLE_CACHE, _UNIVERSAL_BLUE_SOURCE
    if _UNIVERSAL_BLUE_TABLE_CACHE is not None:
        return _UNIVERSAL_BLUE_TABLE_CACHE, _UNIVERSAL_BLUE_SOURCE

    parsed = []
    try:
        import csv
        import io
        req = urllib.request.Request(
            'https://www.rainviewer.com/files/rainviewer_api_colors_table.csv',
            headers={'User-Agent': 'MOVMASSA-WebGIS/2.5 (contato@movmassa.com.br)'}
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            if resp.status == 200:
                text = resp.read().decode('utf-8', errors='ignore')
                rows = list(csv.reader(io.StringIO(text)))
                if rows:
                    header = [h.strip() for h in rows[0]]
                    col_idx = next((i for i, h in enumerate(header) if 'universal blue' in h.lower()), None)
                    if col_idx is not None:
                        for row in rows[1:]:
                            if len(row) <= col_idx:
                                continue
                            try:
                                dbz_val = int(float(row[0].strip()))
                                hx = row[col_idx].strip().lstrip('#')
                                if len(hx) >= 6:
                                    a_val = int(hx[6:8], 16) if len(hx) >= 8 else 255
                                    if a_val == 0:
                                        continue
                                    r_v = int(hx[0:2], 16)
                                    g_v = int(hx[2:4], 16)
                                    b_v = int(hx[4:6], 16)
                                    if 0 <= dbz_val <= 70:
                                        parsed.append((dbz_val, r_v, g_v, b_v, a_val))
                            except Exception:
                                continue
    except Exception as e:
        print(f"[!] Aviso ao baixar tabela CSV oficial RainViewer (usando fallback calibrado): {e}")

    if len(parsed) >= 10:
        _UNIVERSAL_BLUE_TABLE_CACHE = parsed
        _UNIVERSAL_BLUE_SOURCE = 'rainviewer_official_csv'
    else:
        _UNIVERSAL_BLUE_TABLE_CACHE = list(UNIVERSAL_BLUE_STOPS)
        _UNIVERSAL_BLUE_SOURCE = 'calibrated_fallback'
    return _UNIVERSAL_BLUE_TABLE_CACHE, _UNIVERSAL_BLUE_SOURCE

ERA5_DATASET = 'ECMWF/ERA5_LAND/DAILY_AGGR'
GPM_DATASET = 'NASA/GPM_L3/IMERG_V07'
ERA5_PALETTE = [
    '#e0f2fe',  # 0.5 mm - chuva muito fraca
    '#7dd3fc',  # chuva fraca
    '#38bdf8',  # moderada
    '#0284c7',  # moderada-forte
    '#1d4ed8',  # forte
    '#7c3aed',  # muito forte
    '#db2777',  # severa
    '#dc2626',  # extrema
]
GPM_PALETTE = [
    '#cffafe',  # fraca
    '#38bdf8',  # leve
    '#0284c7',  # moderada
    '#22c55e',  # moderada-forte
    '#eab308',  # forte
    '#f97316',  # muito forte
    '#ef4444',  # severa
    '#a855f7',  # extrema
]


def _find_gee_credentials():
    """
    Procura credenciais de Service Account do Google Earth Engine em:
      1. Variável de ambiente GEE_SERVICE_ACCOUNT_JSON (conteúdo JSON direto)
      2. Variável de ambiente GEE_KEY_FILE (caminho do arquivo .json)
      3. Arquivo gee-key.json em locais padrão do servidor (/home/ubuntu/movmassa, app_webgis, raiz)
    Retorna (email, key_data_or_path, is_json_str, project_id) ou None.
    """
    env_json = (os.environ.get('GEE_SERVICE_ACCOUNT_JSON') or '').strip()
    if env_json:
        try:
            data = json.loads(env_json)
            email = data.get('client_email')
            project_id = os.environ.get('GEE_PROJECT_ID') or data.get('project_id')
            if email:
                return email, env_json, True, project_id
        except Exception as e:
            return None, f'JSON inválido em GEE_SERVICE_ACCOUNT_JSON: {e}', False, None

    base_dir = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.environ.get('GEE_KEY_FILE', '').strip(),
        '/home/ubuntu/movmassa/gee-key.json',
        os.path.join(base_dir, 'gee-key.json'),
        os.path.join(base_dir, '..', 'gee-key.json'),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                email = data.get('client_email')
                project_id = os.environ.get('GEE_PROJECT_ID') or data.get('project_id')
                if email:
                    return email, path, False, project_id
            except Exception as e:
                return None, f'Erro ao ler chave GEE ({path}): {e}', False, None

    return None, None, False, None


def init_gee(force=False):
    """Inicializa o cliente Python do Google Earth Engine usando Service Account."""
    global _GEE_INITIALIZED, _GEE_INIT_ERROR, _GEE_PROJECT_ID, _GEE_CLIENT_EMAIL

    if _GEE_INITIALIZED and not force:
        return True, None

    try:
        import ee
    except ImportError:
        _GEE_INIT_ERROR = 'Biblioteca earthengine-api não instalada no servidor.'
        return False, _GEE_INIT_ERROR

    email, key_ref, is_json_str, project_id = _find_gee_credentials()
    if not email:
        _GEE_INIT_ERROR = key_ref or 'Chave de Conta de Serviço do Google Earth Engine (gee-key.json) ainda não configurada no servidor.'
        return False, _GEE_INIT_ERROR

    try:
        if is_json_str:
            credentials = ee.ServiceAccountCredentials(email, key_data=key_ref)
        else:
            credentials = ee.ServiceAccountCredentials(email, key_file=key_ref)

        if project_id:
            ee.Initialize(credentials=credentials, project=project_id)
        else:
            ee.Initialize(credentials=credentials)

        _GEE_INITIALIZED = True
        _GEE_INIT_ERROR = None
        _GEE_PROJECT_ID = project_id
        _GEE_CLIENT_EMAIL = email
        return True, None
    except Exception as e:
        _GEE_INITIALIZED = False
        _GEE_INIT_ERROR = f'Falha ao autenticar no Google Earth Engine: {e}'
        return False, _GEE_INIT_ERROR


def get_gee_status():
    ok, err = init_gee()
    return {
        'configured': ok,
        'datasets': {
            'era5_land': ERA5_DATASET,
            'gpm_imerg': GPM_DATASET,
        },
        'project_id': _GEE_PROJECT_ID,
        'service_account': _GEE_CLIENT_EMAIL,
        'error': err,
    }


def _resolve_era5_dates(ee_mod, mode, start_date_str=None, end_date_str=None):
    """
    Resolve (start_dt, end_dt_inclusive, days_count) para o dataset ERA5-Land Daily.
    Para modos 'latest_*', consulta a data mais recente disponível no catálogo ERA5-Land no GEE.
    """
    mode = (mode or 'latest_5d').strip().lower()

    if mode == 'custom' and start_date_str and end_date_str:
        s_dt = datetime.strptime(start_date_str.strip(), '%Y-%m-%d')
        e_dt = datetime.strptime(end_date_str.strip(), '%Y-%m-%d')
        if e_dt < s_dt:
            s_dt, e_dt = e_dt, s_dt
        days = max((e_dt - s_dt).days + 1, 1)
        if days > 60:
            s_dt = e_dt - timedelta(days=59)
            days = 60
        return s_dt, e_dt, days

    # Descobre a imagem mais recente disponível no ERA5-Land (latência típica 5-9 dias)
    col = ee_mod.ImageCollection(ERA5_DATASET).select('total_precipitation_sum')
    # Busca janela dos últimos 30 dias para achar rapidamente a imagem mais recente
    today_utc = datetime.now(timezone.utc)
    search_start = (today_utc - timedelta(days=40)).strftime('%Y-%m-%d')
    latest_img = col.filterDate(search_start, (today_utc + timedelta(days=1)).strftime('%Y-%m-%d')).sort('system:time_start', False).first()
    latest_ms = latest_img.get('system:time_start').getInfo()
    if latest_ms:
        e_dt = datetime.fromtimestamp(latest_ms / 1000.0, tz=timezone.utc).replace(tzinfo=None)
    else:
        e_dt = (today_utc - timedelta(days=7)).replace(tzinfo=None)

    if mode == 'latest_1d':
        days = 1
    elif mode == 'latest_10d':
        days = 10
    else:
        days = 5

    s_dt = e_dt - timedelta(days=days - 1)
    return s_dt, e_dt, days


def get_era5_rain_tile(mode='latest_5d', start_date=None, end_date=None):
    """
    Gera e cacheia a URL de Tiles XYZ (Leaflet) do Google Earth Engine com a
    precipitação acumulada (mm) da reanálise ECMWF ERA5-Land.
    """
    ok, err = init_gee()
    if not ok:
        return {
            'configured': False,
            'error': err,
            'dataset': ERA5_DATASET,
        }

    cache_key = (mode or 'latest_5d', start_date or '', end_date or '')
    now = time.time()
    cached = _ERA5_TILE_CACHE.get(cache_key)
    if cached and cached[0] > now:
        return cached[1]

    try:
        import ee

        s_dt, e_dt, days = _resolve_era5_dates(ee, mode, start_date, end_date)
        s_str = s_dt.strftime('%Y-%m-%d')
        # filterDate no GEE tem data final exclusiva, então somamos +1 dia
        e_excl_str = (e_dt + timedelta(days=1)).strftime('%Y-%m-%d')
        e_incl_str = e_dt.strftime('%Y-%m-%d')

        col = (
            ee.ImageCollection(ERA5_DATASET)
            .filterDate(s_str, e_excl_str)
            .select('total_precipitation_sum')
        )

        # Converte metros -> milímetros (mm) e soma o período
        rain_mm = col.sum().multiply(1000.0)
        # Mantém transparente onde praticamente não choveu (< 0.5 mm)
        rain_masked = rain_mm.updateMask(rain_mm.gte(0.5))

        # Recorte suave para a América do Sul / Brasil (evita custo desnecessário global)
        brazil_bbox = ee.Geometry.Rectangle([-74.5, -34.5, -34.0, 6.0])
        rain_clipped = rain_masked.clip(brazil_bbox)

        if days <= 1:
            max_mm = 80
        elif days <= 5:
            max_mm = 200
        elif days <= 10:
            max_mm = 300
        else:
            max_mm = min(max(days * 25, 250), 600)

        vis_params = {
            'min': 0.5,
            'max': max_mm,
            'palette': ERA5_PALETTE,
        }

        map_id = rain_clipped.getMapId(vis_params)
        tile_url = map_id['tile_fetcher'].url_format

        payload = {
            'configured': True,
            'tile_url': tile_url,
            'dataset': ERA5_DATASET,
            'mode': mode,
            'period_start': s_str,
            'period_end': e_incl_str,
            'days': days,
            'min_mm': 0.5,
            'max_mm': max_mm,
            'palette': ERA5_PALETTE,
        }
        # Cache por 20 minutos (tokens de tile do GEE duram horas)
        _ERA5_TILE_CACHE[cache_key] = (now + 1200, payload)
        return payload
    except Exception as e:
        return {
            'configured': True,
            'error': f'Erro ao gerar camada ERA5-Land no Google Earth Engine: {e}',
            'dataset': ERA5_DATASET,
        }


def query_era5_point(lat, lng, start_date, end_date):
    """Consulta o valor exato de precipitação acumulada (mm) no ponto clicado via GEE ERA5-Land."""
    ok, err = init_gee()
    if not ok:
        return {'configured': False, 'error': err}

    try:
        import ee
        s_dt = datetime.strptime(start_date.strip(), '%Y-%m-%d')
        e_dt = datetime.strptime(end_date.strip(), '%Y-%m-%d')
        e_excl = (e_dt + timedelta(days=1)).strftime('%Y-%m-%d')

        col = (
            ee.ImageCollection(ERA5_DATASET)
            .filterDate(s_dt.strftime('%Y-%m-%d'), e_excl)
            .select('total_precipitation_sum')
        )
        rain_mm = col.sum().multiply(1000.0)
        pt = ee.Geometry.Point([float(lng), float(lat)])
        val = rain_mm.reduceRegion(
            reducer=ee.Reducer.first(),
            geometry=pt,
            scale=11132,
            bestEffort=True
        ).get('total_precipitation_sum').getInfo()

        return {
            'configured': True,
            'lat': float(lat),
            'lng': float(lng),
            'period_start': start_date,
            'period_end': end_date,
            'precipitation_mm': round(float(val), 2) if val is not None else 0.0,
            'dataset': ERA5_DATASET,
        }
    except Exception as e:
        return {'configured': True, 'error': str(e)}


def get_gpm_rain_tile(mode='latest_30m'):
    """
    Gera e cacheia a URL de Tiles XYZ (Leaflet) do Google Earth Engine usando
    NASA GPM IMERG V07 (NASA/GPM_L3/IMERG_V07, banda 'precipitation' em mm/h a cada 30 min).
    Modos:
      - 'latest_30m': taxa instantânea mais recente disponível (mm/h)
      - 'latest_3h':  acumulado das últimas 3h disponíveis (sum * 0.5 = mm)
      - 'latest_24h': acumulado das últimas 24h disponíveis (sum * 0.5 = mm)
      - 'latest_72h': acumulado das últimas 72h disponíveis (sum * 0.5 = mm)
    """
    ok, err = init_gee()
    if not ok:
        return {
            'configured': False,
            'error': err,
            'dataset': GPM_DATASET,
        }

    mode = (mode or 'latest_30m').strip().lower()
    now = time.time()
    cached = _GPM_TILE_CACHE.get(mode)
    if cached and cached[0] > now:
        return cached[1]

    try:
        import ee

        today_utc = datetime.now(timezone.utc)
        search_start = (today_utc - timedelta(days=7)).strftime('%Y-%m-%d')
        search_end = (today_utc + timedelta(days=1)).strftime('%Y-%m-%d')

        col_recent = (
            ee.ImageCollection(GPM_DATASET)
            .filterDate(search_start, search_end)
            .select('precipitation')
        )
        latest_img = col_recent.sort('system:time_start', False).first()
        latest_ms = latest_img.get('system:time_start').getInfo()
        if not latest_ms:
            return {
                'configured': True,
                'error': 'Nenhuma cena recente encontrada no NASA GPM IMERG V07.',
                'dataset': GPM_DATASET,
            }

        end_utc = datetime.fromtimestamp(latest_ms / 1000.0, tz=timezone.utc)
        end_excl_utc = end_utc + timedelta(minutes=30)
        brazil_bbox = ee.Geometry.Rectangle([-74.5, -34.5, -34.0, 6.0])

        if mode == 'latest_3h':
            hours = 3
            start_utc = end_utc - timedelta(hours=hours) + timedelta(minutes=30)
            img_val = col_recent.filterDate(start_utc.isoformat(), end_excl_utc.isoformat()).sum().multiply(0.5)
            unit = 'mm'
            min_val, max_val = 0.5, 60
        elif mode == 'latest_24h':
            hours = 24
            start_utc = end_utc - timedelta(hours=hours) + timedelta(minutes=30)
            img_val = col_recent.filterDate(start_utc.isoformat(), end_excl_utc.isoformat()).sum().multiply(0.5)
            unit = 'mm'
            min_val, max_val = 0.5, 120
        elif mode == 'latest_72h':
            hours = 72
            start_utc = end_utc - timedelta(hours=hours) + timedelta(minutes=30)
            img_val = col_recent.filterDate(start_utc.isoformat(), end_excl_utc.isoformat()).sum().multiply(0.5)
            unit = 'mm'
            min_val, max_val = 0.5, 200
        else:
            mode = 'latest_30m'
            hours = 0.5
            start_utc = end_utc
            img_val = latest_img
            unit = 'mm/h'
            min_val, max_val = 0.2, 30

        img_masked = img_val.updateMask(img_val.gte(min_val)).clip(brazil_bbox)
        vis_params = {
            'min': min_val,
            'max': max_val,
            'palette': GPM_PALETTE,
        }
        map_id = img_masked.getMapId(vis_params)
        tile_url = map_id['tile_fetcher'].url_format

        start_brt = start_utc - timedelta(hours=3)
        end_brt = end_utc - timedelta(hours=3)

        payload = {
            'configured': True,
            'tile_url': tile_url,
            'dataset': GPM_DATASET,
            'mode': mode,
            'hours': hours,
            'unit': unit,
            'min_val': min_val,
            'max_val': max_val,
            'start_iso': start_utc.strftime('%Y-%m-%dT%H:%M:%SZ'),
            'end_iso': end_excl_utc.strftime('%Y-%m-%dT%H:%M:%SZ'),
            'start_brt': start_brt.strftime('%d/%m %H:%M'),
            'end_brt': end_brt.strftime('%d/%m/%Y %H:%M (BRT)'),
            'end_hhmm': end_brt.strftime('%d/%m %H:%M'),
            'palette': GPM_PALETTE,
        }
        # Cache por 10 minutos (cadência do GPM é 30 min)
        _GPM_TILE_CACHE[mode] = (now + 600, payload)
        return payload
    except Exception as e:
        return {
            'configured': True,
            'error': f'Erro ao gerar camada NASA GPM IMERG V07 no GEE: {e}',
            'dataset': GPM_DATASET,
        }


def query_gpm_point(lat, lng, mode='latest_30m', start_iso=None, end_iso=None):
    """Consulta o valor exato (mm/h ou mm acumulado) no ponto clicado via NASA GPM IMERG V07."""
    ok, err = init_gee()
    if not ok:
        return {'configured': False, 'error': err}

    try:
        import ee
        mode = (mode or 'latest_30m').strip().lower()
        col = ee.ImageCollection(GPM_DATASET).filterDate(start_iso, end_iso).select('precipitation')
        if mode == 'latest_30m':
            img = col.sort('system:time_start', False).first()
            unit = 'mm/h'
        else:
            img = col.sum().multiply(0.5)
            unit = 'mm'

        pt = ee.Geometry.Point([float(lng), float(lat)])
        val = img.reduceRegion(
            reducer=ee.Reducer.first(),
            geometry=pt,
            scale=11132,
            bestEffort=True
        ).get('precipitation').getInfo()

        return {
            'configured': True,
            'lat': float(lat),
            'lng': float(lng),
            'mode': mode,
            'unit': unit,
            'value': round(float(val), 2) if val is not None else 0.0,
            'dataset': GPM_DATASET,
        }
    except Exception as e:
        return {'configured': True, 'error': str(e)}


def get_realtime_radar_tile():
    """
    Consulta a API pública gratuita do RainViewer (radar meteorológico em tempo real)
    com cache de 2 minutos e retorna a URL de tiles XYZ pronta para o Leaflet.
    """
    now = time.time()
    if _RADAR_CACHE['payload'] and _RADAR_CACHE['expires_at'] > now:
        return _RADAR_CACHE['payload']

    try:
        req = urllib.request.Request(
            'https://api.rainviewer.com/public/weather-maps.json',
            headers={'User-Agent': 'MOVMASSA-WebGIS/2.5 (contato@movmassa.com.br)'}
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode('utf-8'))

        host = data.get('host', 'https://tilecache.rainviewer.com')
        past_frames = (data.get('radar') or {}).get('past') or []
        if not past_frames:
            return {'ok': False, 'error': 'Nenhum frame de radar disponível no momento.'}

        latest = past_frames[-1]
        ts = int(latest.get('time', 0))
        path = latest.get('path', '')
        # Esquema de cor 2 (Universal Blue) + smooth=1 + snow=1
        tile_url = f"{host}{path}/256/{{z}}/{{x}}/{{y}}/2/1_1.png"

        # Horário de Brasília (UTC-3)
        brt_dt = datetime.fromtimestamp(ts, tz=timezone.utc) - timedelta(hours=3)
        payload = {
            'ok': True,
            'host': host,
            'path': path,
            'tile_url': tile_url,
            'timestamp_utc': ts,
            'updated_brt': brt_dt.strftime('%d/%m/%Y %H:%M (BRT)'),
            'updated_hhmm': brt_dt.strftime('%H:%M'),
            'source': 'RainViewer Radar Meteorológico (Mosaico DECEA/INEA)',
        }
        _RADAR_CACHE['payload'] = payload
        _RADAR_CACHE['expires_at'] = now + 120
        return payload
    except Exception as e:
        return {'ok': False, 'error': f'Erro ao consultar radar meteorológico: {e}'}


def _latlng_to_tile_pixel(lat, lng, zoom=7, tile_size=256):
    """Converte (lat, lng) WGS84 em índice de tile Web Mercator (tx, ty) e pixel exato (px, py)."""
    import math
    lat_clamped = max(min(float(lat), 85.05112878), -85.05112878)
    lng_f = float(lng)
    n = 2 ** zoom
    x_float = (lng_f + 180.0) / 360.0 * n
    lat_rad = math.radians(lat_clamped)
    y_float = (1.0 - math.log(math.tan(lat_rad) + 1.0 / math.cos(lat_rad)) / math.pi) / 2.0 * n

    tx = int(math.floor(x_float)) % n
    ty = max(0, min(n - 1, int(math.floor(y_float))))
    px = max(0, min(tile_size - 1, int((x_float - math.floor(x_float)) * tile_size)))
    py = max(0, min(tile_size - 1, int((y_float - math.floor(y_float)) * tile_size)))
    return tx, ty, px, py


def _classify_dbz(dbz):
    if dbz < 15:
        return 'Garoa muito fraca / Eco residual', '#38bdf8'
    if dbz < 25:
        return 'Chuva Fraca', '#0284c7'
    if dbz < 35:
        return 'Chuva Moderada', '#1d4ed8'
    if dbz < 45:
        return 'Chuva Forte', '#eab308'
    if dbz < 55:
        return 'Chuva Muito Forte / Tempestade', '#f97316'
    return 'Tempestade Severa (Possível Granizo)', '#dc2626'


def _dbz_to_marshall_palmer_mmh(dbz):
    """Estimativa empírica de referência (Marshall-Palmer: Z = 200 * R^1.6)."""
    try:
        z_lin = 10.0 ** (float(dbz) / 10.0)
        rate = (z_lin / 200.0) ** (1.0 / 1.6)
        return round(rate, 2)
    except Exception:
        return 0.0


def _match_universal_blue_dbz(r, g, b, a=255):
    """
    Compara o pixel RGBA contra a tabela Universal Blue (incluindo canal Alpha/transparência).
    Retorna (dbz, euclidean_rgba_delta, palette_source).
    """
    import math
    table, source = _get_universal_blue_table()
    best_dbz = 15
    best_weighted = 10 ** 9
    best_delta = 0.0
    for dbz, sr, sg, sb, sa in table:
        # Distância ponderada RGB + peso para canal alpha (transparência)
        weighted = 2 * (r - sr) ** 2 + 4 * (g - sg) ** 2 + 3 * (b - sb) ** 2 + 1.5 * (a - sa) ** 2
        if weighted < best_weighted:
            best_weighted = weighted
            best_dbz = dbz
            best_delta = math.sqrt((r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2 + (a - sa) ** 2)
    return best_dbz, round(best_delta, 1), source


def _fetch_radar_tile_image(host, path, scheme, z, tx, ty):
    """Baixa e cacheia por 2 minutos o PNG 256x256 de um tile do RainViewer."""
    import io
    from PIL import Image

    key = (path, scheme, z, tx, ty)
    now = time.time()
    cached = _RADAR_TILE_IMG_CACHE.get(key)
    if cached and cached[0] > now:
        return cached[1]

    # Limpeza simples de cache antigo para manter RAM mínima
    if len(_RADAR_TILE_IMG_CACHE) > 40:
        for k in list(_RADAR_TILE_IMG_CACHE.keys()):
            if _RADAR_TILE_IMG_CACHE[k][0] <= now:
                _RADAR_TILE_IMG_CACHE.pop(k, None)

    url = f"{host}{path}/256/{z}/{tx}/{ty}/{scheme}/0_0.png"
    req = urllib.request.Request(
        url,
        headers={'User-Agent': 'MOVMASSA-WebGIS/2.5 (contato@movmassa.com.br)'}
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        if resp.status != 200:
            return None
        raw = resp.read()
    img = Image.open(io.BytesIO(raw)).convert('RGBA')
    _RADAR_TILE_IMG_CACHE[key] = (now + 120, img)
    return img


def query_radar_pixel(lat, lng):
    """
    Lê exatamente o pixel clicado no mosaico de radar RainViewer (Esquema 2 Universal Blue
    sem suavização, zoom nativo 7), decodificando a refletividade (dBZ) pela tabela oficial
    da RainViewer, classificação operacional e taxa empírica de referência (Marshall-Palmer).
    """
    radar_meta = get_realtime_radar_tile()
    if not radar_meta.get('ok'):
        return {'ok': False, 'error': radar_meta.get('error') or 'Radar indisponível no momento.'}

    host = radar_meta.get('host', 'https://tilecache.rainviewer.com')
    path = radar_meta.get('path', '')
    zoom = 7
    tx, ty, px, py = _latlng_to_tile_pixel(lat, lng, zoom=zoom, tile_size=256)

    try:
        img = _fetch_radar_tile_image(host, path, scheme=2, z=zoom, tx=tx, ty=ty)
    except Exception as e:
        return {'ok': False, 'error': f'Não foi possível ler o tile de radar para esta área: {e}'}

    if img is None:
        return {'ok': False, 'error': 'Tile de radar indisponível para esta área.'}

    r, g, b, a = img.getpixel((px, py))
    swatch_hex = f"#{r:02x}{g:02x}{b:02x}"
    swatch_rgba_hex = f"#{r:02x}{g:02x}{b:02x}{a:02x}"

    # Descarta pixels transparentes ou resíduos de antialiasing de borda (alpha < 16)
    if a < 16:
        return {
            'ok': True,
            'has_rain': False,
            'lat': float(lat),
            'lng': float(lng),
            'dbz': None,
            'classification': 'Sem eco de precipitação detectado neste pixel',
            'badge_color': '#64748b',
            'pixel_rgba': [r, g, b, a],
            'pixel_hex': swatch_rgba_hex,
            'ref_mmh': 0.0,
            'ref_mmh_label': '0 mm/h (sem eco de radar)',
            'sampling_note': f"Tile nativo Z{zoom} sem suavização (smooth=0, snow=0); pixel ({px},{py}) lido antes de reamostragem no navegador.",
            'updated_brt': radar_meta.get('updated_brt'),
            'tile_info': f"Z{zoom} ({tx}, {ty}) • px ({px}, {py})",
            'source': radar_meta.get('source'),
        }

    dbz, rgba_delta, palette_source = _match_universal_blue_dbz(r, g, b, a)
    cls_label, badge_color = _classify_dbz(dbz)

    # Qualidade do casamento RGB/RGBA (detecta desvios por compressão/renderização)
    if rgba_delta <= 5.0:
        match_quality = 'Correspondência exata com a tabela Universal Blue'
    elif rgba_delta <= 30.0:
        match_quality = 'Correspondência aproximada (variação leve de renderização/compressão)'
    else:
        match_quality = 'Aproximação cromática (pixel de borda ou transparência parcial)'

    # Acima de 55 dBZ a relação empírica Marshall-Palmer satura por influência de gelo/granizo
    if dbz > 55:
        ref_mmh = None
        ref_mmh_label = '> 100 mm/h (possível granizo — relação Z–R saturada)'
    else:
        ref_mmh = _dbz_to_marshall_palmer_mmh(dbz)
        ref_mmh_label = f'~{ref_mmh} mm/h'

    return {
        'ok': True,
        'has_rain': True,
        'lat': float(lat),
        'lng': float(lng),
        # Produto 1: Refletividade do radar (grandeza física medida em dBZ)
        'dbz': int(dbz),
        # Produto 2: Classificação qualitativa operacional da intensidade
        'classification': cls_label,
        'badge_color': badge_color,
        # Produto 3: Estimativa empírica de intensidade de precipitação (NÃO é medição pluviométrica direta)
        'ref_mmh': ref_mmh,
        'ref_mmh_label': ref_mmh_label,
        'zr_formula': 'Marshall–Palmer (Z = 200·R^1.6) — estimativa empírica, não medição pluviométrica direta',
        # Metadados de auditoria de decodificação e amostragem
        'pixel_hex': swatch_hex,
        'pixel_rgba_hex': swatch_rgba_hex,
        'pixel_rgba': [r, g, b, a],
        'rgba_delta': rgba_delta,
        'match_quality': match_quality,
        'palette_source': palette_source,
        'decode_mode': 'universal_blue_rgba_unsmoothed',
        'sampling_note': f"Pixel nativo Z{zoom} ({px},{py}) extraído de tile sem suavização (smooth=0, snow=0), antes de reamostragem no navegador.",
        'updated_brt': radar_meta.get('updated_brt'),
        'tile_info': f"Z{zoom} ({tx}, {ty}) • px ({px}, {py})",
        'source': radar_meta.get('source'),
    }
