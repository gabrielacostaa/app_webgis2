document.addEventListener("DOMContentLoaded", function() {
    // Inicializa o mapa focado em Angra dos Reis
    var map = L.map('map').setView([-23.00, -44.31], 11);

    // 1. Definição dos Mapas de Fundo (Basemaps 100% Gratuitos e sem Watermark)
    var googleSat = L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains:['mt0','mt1','mt2','mt3'],
        attribution: '&copy; Google Satellite'
    });

    var esriDark = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Dark Canvas'
    });

    var esriLight = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Light Canvas'
    });

    var osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
    });

    var esriTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Topographic'
    });

    var esriSatellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
    });

    // Adiciona o Google Satélite como padrão
    googleSat.addTo(map);

    var baseMapLayers = {
        'googleSat': googleSat,
        'darkMatter': esriDark,
        'cartoPositron': esriLight,
        'osm': osm,
        'topo': esriTopo,
        'esri': esriSatellite
    };

    var currentBasemap = googleSat;

    // Conectar botões de vidro dos Mapas de Fundo (Basemaps)
    var basemapBtns = document.querySelectorAll('.basemap-glass-btn');
    basemapBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
            var selectedKey = this.getAttribute('data-basemap');
            var newLayer = baseMapLayers[selectedKey];
            if (newLayer && newLayer !== currentBasemap) {
                map.removeLayer(currentBasemap);
                newLayer.addTo(map);
                currentBasemap = newLayer;

                basemapBtns.forEach(function(b) { b.classList.remove('active'); });
                this.classList.add('active');
            }
        });
    });

    // Botão de Recolher/Expandir Barra Lateral Flutuante (Glassmorphism)
    var btnToggleSidebar = document.getElementById('btnToggleGisSidebar');
    var gisSidebar = document.getElementById('gisSidebar');
    var iconToggleSidebar = document.getElementById('iconToggleSidebar');

    if (btnToggleSidebar && gisSidebar) {
        btnToggleSidebar.addEventListener('click', function() {
            gisSidebar.classList.toggle('collapsed');
            btnToggleSidebar.classList.toggle('sidebar-collapsed');
            if (gisSidebar.classList.contains('collapsed')) {
                if (iconToggleSidebar) iconToggleSidebar.className = 'bi bi-chevron-right fs-5';
            } else {
                if (iconToggleSidebar) iconToggleSidebar.className = 'bi bi-chevron-left fs-5';
            }
            setTimeout(function() { map.invalidateSize(); }, 350);
        });
    }

    var baseMaps = {
        "Google Satellite (HD)": googleSat,
        "Dark Canvas (Escuro)": esriDark,
        "Light Canvas (Claro)": esriLight,
        "OpenStreetMap (Ruas)": osm,
        "Relevo Topográfico (Esri)": esriTopo,
        "Esri Satellite": esriSatellite
    };

    var overlayMaps = {};
    var layerControl = L.control.layers(baseMaps, overlayMaps, { collapsed: true, position: 'topright' }).addTo(map);

    function getRandomColor() {
        var colors = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DB2777', '#059669', '#4F46E5'];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    // Gerenciador de Legenda Dinâmica
    var activeLegendItems = {};

    // Botão de Recolher/Expandir Legenda Flutuante
    var btnToggleLegend = document.getElementById('btnToggleLegend');
    var mapLegendCard = document.getElementById('mapLegendCard');
    var iconToggleLegend = document.getElementById('iconToggleLegend');
    if (btnToggleLegend && mapLegendCard) {
        btnToggleLegend.addEventListener('click', function() {
            mapLegendCard.classList.toggle('collapsed');
            if (iconToggleLegend) {
                iconToggleLegend.className = mapLegendCard.classList.contains('collapsed')
                    ? 'bi bi-chevron-up'
                    : 'bi bi-chevron-down';
            }
        });
    }

    function updateDynamicLegend() {
        var container = document.getElementById('map-legend-content');
        if (!container) return;

        var keys = Object.keys(activeLegendItems);
        if (keys.length === 0) {
            container.innerHTML = '<div class="text-white-50 fst-italic py-1" style="font-size: 10.5px;">Nenhuma camada ativa</div>';
            return;
        }

        var html = '';
        keys.forEach(function(key) {
            html += '<div class="d-flex align-items-center gap-2 mb-2">' + activeLegendItems[key] + '</div>';
        });
        container.innerHTML = html;
    }

    map.on('overlayadd', function(e) {
        if (e.layer && e.layer._layerIdKey && e.layer.legendHtml) {
            activeLegendItems[e.layer._layerIdKey] = e.layer.legendHtml;
            updateDynamicLegend();
        }
    });

    map.on('overlayremove', function(e) {
        if (e.layer && e.layer._layerIdKey) {
            delete activeLegendItems[e.layer._layerIdKey];
            updateDynamicLegend();
        }
    });

    // 1. Símbolo de GPS em BRANCO para Pontos de Deslizamento Registrados (pontos_angra.geojson)
    function createWhiteGPSMarker(latlng) {
        var icon = L.divIcon({
            className: 'gps-marker-container',
            html: '<div class="gps-pin-white shadow-sm"><i class="bi bi-geo-alt-fill"></i></div>',
            iconSize: [26, 26],
            iconAnchor: [13, 26],
            popupAnchor: [0, -26]
        });
        return L.marker(latlng, { icon: icon });
    }

    // 2. Símbolo em AZUL para Pontos de Deslizamento da CURADORIA (/api/occurrences)
    function createBlueGPSMarker(latlng) {
        var icon = L.divIcon({
            className: 'gps-marker-container',
            html: '<div class="gps-pin-blue shadow-sm"><i class="bi bi-geo-alt-fill"></i></div>',
            iconSize: [26, 26],
            iconAnchor: [13, 26],
            popupAnchor: [0, -26]
        });
        return L.marker(latlng, { icon: icon });
    }

    // Função de montagem de popup genérico para atributos de GeoJSON
    function onEachFeature(feature, layer) {
        if (feature.properties) {
            let popupContent = '<div style="max-height: 260px; overflow-y: auto;"><table class="table table-sm table-striped" style="font-size:11px;"><tbody>';
            for (let p in feature.properties) {
                popupContent += `<tr><th class="text-secondary">${p}</th><td>${feature.properties[p]}</td></tr>`;
            }
            popupContent += '</tbody></table></div>';
            layer.bindPopup(popupContent, { maxHeight: 300 });
        }
    }

    // Carregar as camadas vetoriais da API
    fetch('/api/layers')
        .then(response => response.json())
        .then(layers => {
            const layerListDiv = document.getElementById('layer-list');
            if (layerListDiv) layerListDiv.innerHTML = '';
            
            if (layers.length === 0 && layerListDiv) {
                layerListDiv.innerHTML = '<p class="text-muted small">Nenhuma camada cadastrada.</p>';
                return;
            }

            // Item especial: Camada de Pontos da Curadoria (Opcional por demanda)
            const curadoriaDiv = document.createElement('div');
            curadoriaDiv.className = 'gis-layer-item curadoria-item';
            
            const curadoriaLabel = document.createElement('label');
            curadoriaLabel.className = 'form-check-label mb-0 cursor-pointer d-flex align-items-center gap-2';
            curadoriaLabel.htmlFor = 'layer_curadoria_demand';
            curadoriaLabel.innerHTML = `<div><strong class="text-white" style="font-size:12px;">Deslizamentos (Curadoria)</strong><br><small class="text-info fw-semibold" style="font-size:10px;">Ocorrências Oficiais (Pinos Azuis)</small></div>`;
            
            const curadoriaInput = document.createElement('input');
            curadoriaInput.className = 'form-check-input ms-2';
            curadoriaInput.type = 'checkbox';
            curadoriaInput.id = 'layer_curadoria_demand';
            
            curadoriaDiv.appendChild(curadoriaLabel);
            curadoriaDiv.appendChild(curadoriaInput);
            layerListDiv.appendChild(curadoriaDiv);

            let curadoriaClusterGroup = null;

            curadoriaInput.addEventListener('change', function() {
                if (this.checked) {
                    this.disabled = true;
                    curadoriaLabel.innerHTML += ' <span class="spinner-border spinner-border-sm text-primary" role="status"></span>';

                    fetch('/api/occurrences')
                        .then(response => response.json())
                        .then(data => {
                            if (data.features && data.features.length > 0) {
                                curadoriaClusterGroup = (typeof L.markerClusterGroup === 'function')
                                    ? L.markerClusterGroup({ maxClusterRadius: 40 })
                                    : L.featureGroup();

                                var geoJsonLayer = L.geoJSON(data, {
                                    pointToLayer: function (feature, latlng) {
                                        return createBlueGPSMarker(latlng);
                                    },
                                     onEachFeature: function(feature, layer) {
                                         let p = feature.properties;
                                         let levelName = {
                                             'admin_geral': 'Administrador Geral',
                                             'admin_nacional': 'Defesa Civil Nacional',
                                             'admin_estadual': 'Defesa Civil Estadual',
                                             'admin_municipal': 'Defesa Civil Municipal',
                                             'org': 'Organização Parceira',
                                             'user': 'Usuário Registrador'
                                         }[p.responsavel_nivel] || p.responsavel_nivel || 'Curador Responsável';

                                         function fmtRow(label, val) {
                                             if (val === null || val === undefined || String(val).trim() === '' || val === 0 || val === '0') return '';
                                             return `<div class="d-flex justify-content-between py-1 border-bottom" style="font-size:10px;">
                                                 <span class="text-secondary fw-semibold">${label}:</span>
                                                 <span class="fw-bold text-dark text-end ms-2">${val}</span>
                                             </div>`;
                                         }

                                         function fmtSection(accId, title, icon, contentHtml) {
                                             if (!contentHtml || contentHtml.trim() === '') return '';
                                             return `
                                                 <div class="accordion-item border-0 mb-1 rounded-2 overflow-hidden shadow-sm">
                                                     <h2 class="accordion-header" id="heading_${accId}_${p.id}">
                                                         <button class="accordion-button collapsed py-1.5 px-2 bg-light text-dark fw-bold" style="font-size: 10px;" type="button" data-bs-toggle="collapse" data-bs-target="#collapse_${accId}_${p.id}">
                                                             ${icon} ${title}
                                                         </button>
                                                     </h2>
                                                     <div id="collapse_${accId}_${p.id}" class="accordion-collapse collapse" data-bs-parent="#dictAccordion_${p.id}">
                                                         <div class="accordion-body p-2 bg-white">
                                                             ${contentHtml}
                                                         </div>
                                                     </div>
                                                 </div>
                                             `;
                                         }

                                         function withUnit(val, unit, prefix = false) {
                                             if (val === null || val === undefined) return '';
                                             let strVal = String(val).trim();
                                             if (strVal === '' || strVal === '0') return '';
                                             if (strVal.toLowerCase().includes(unit.toLowerCase())) return strVal;
                                             return prefix ? `${unit} ${strVal}` : `${strVal} ${unit}`;
                                         }

                                         let climaHtml = fmtRow('Precipitação Evento', withUnit(p.clima_precipitacao_evento, 'mm')) +
                                                         fmtRow('Precipitação Mensal', withUnit(p.clima_precipitacao_mensal, 'mm')) +
                                                         fmtRow('Acumulado 5d', withUnit(p.clima_precipitacao_5d, 'mm')) +
                                                         fmtRow('Acumulado 10d', withUnit(p.clima_precipitacao_10d, 'mm')) +
                                                         fmtRow('Vento', withUnit(p.clima_vento, 'm/s')) +
                                                         fmtRow('Temperatura', withUnit(p.clima_temperatura, 'ºC')) +
                                                         fmtRow('Pressão', withUnit(p.clima_pressao, 'atm')) +
                                                         fmtRow('Evapotranspiração', p.clima_evapotranspiracao);

                                         let soloHtml = fmtRow('Classe do Solo', p.ped_classe_solo) +
                                                        fmtRow('Profundidade Regolito', withUnit(p.ped_profundidade, 'm')) +
                                                        fmtRow('Textura', p.ped_textura) +
                                                        fmtRow('Porosidade', withUnit(p.ped_porosidade, '%')) +
                                                        fmtRow('UCC', p.ped_ucc) +
                                                        fmtRow('CAD', p.ped_cad) +
                                                        fmtRow('Permeabilidade K', p.ped_k) +
                                                        fmtRow('Umidade no Evento', withUnit(p.ped_umidade_evento, '%'));

                                         let relevoHtml = fmtRow('Declividade', withUnit(p.geo_declividade, '%')) +
                                                          fmtRow('Altitude', withUnit(p.geo_altitude, 'm')) +
                                                          fmtRow('Forma do Terreno', p.geo_forma_terreno) +
                                                          fmtRow('Orientação Encosta', p.geo_orientacao) +
                                                          fmtRow('Curvatura', p.geo_curvatura) +
                                                          fmtRow('Tipo de Rocha', p.geol_tipo_rocha) +
                                                          fmtRow('Composição Rocha', p.geol_composicao) +
                                                          fmtRow('Estrutura', p.geol_estrutura) +
                                                          fmtRow('Tectonismo', p.geol_tectonismo);

                                         let antropHtml = fmtRow('Escavação / Cortes', p.antrop_escavacao) +
                                                          fmtRow('Sobrecarga no Topo', p.antrop_sobrecarga) +
                                                          fmtRow('Uso do Solo', p.antrop_tipo_uso) +
                                                          fmtRow('Mineração', p.antrop_mineracao);

                                         let econHtml = fmtRow('Custo Total Est.', withUnit(p.econ_custo_total, 'R$', true)) +
                                                        fmtRow('Infraestrutura Afetada', p.econ_infraestrutura) +
                                                        fmtRow('Patrimônio Privado', p.econ_patrimonio_privado) +
                                                        fmtRow('Patrimônio Público', p.econ_patrimonio_publico) +
                                                        fmtRow('Danos Agrícolas', p.econ_agri_cultura) +
                                                        fmtRow('Custo Recuperação', withUnit(p.econ_custo_recuperacao, 'R$', true)) +
                                                        fmtRow('Interrupção Serviços', p.econ_interrupcao_setores);

                                         let socHtml = fmtRow('Mortos', p.n_mortos) +
                                                       fmtRow('Feridos', p.n_feridos) +
                                                       fmtRow('Desalojados', withUnit(p.soc_n_desalojados, 'desalojados')) +
                                                       fmtRow('Desabrigados', withUnit(p.soc_n_desabrigados, 'desabrigados')) +
                                                       fmtRow('Desaparecidos', withUnit(p.soc_n_desaparecidos, 'desaparecidos')) +
                                                       fmtRow('Famílias Atingidas', p.soc_n_familias) +
                                                       fmtRow('Impacto Ambiental', p.amb_tipo_impacto) +
                                                       fmtRow('Área Atingida Amb.', withUnit(p.amb_area_atingida, 'ha')) +
                                                       fmtRow('Status Recuperação', p.amb_status_recuperacao);

                                         let dictAccordionHtml = fmtSection('clima', 'Clima & Meteorologia', '⛅', climaHtml) +
                                                                 fmtSection('solo', 'Pedologia & Solo', '🏜️', soloHtml) +
                                                                 fmtSection('relevo', 'Geomorfologia & Geologia', '⛰️', relevoHtml) +
                                                                 fmtSection('antrop', 'Fatores Antrópicos', '🚜', antropHtml) +
                                                                 fmtSection('econ', 'Impacto Econômico', '💰', econHtml) +
                                                                 fmtSection('soc', 'Impacto Social & Ambiental', '👥', socHtml);

                                         let popupContent = `
                                             <div style="max-width: 380px; font-size: 11px; max-height: 480px; overflow-y: auto;" class="p-1">
                                                 <div class="d-flex justify-content-between align-items-center mb-1">
                                                     <span class="badge bg-primary text-white"><i class="bi bi-patch-check-fill"></i> Origem: ${p.origem || 'Curadoria'}</span>
                                                     <span class="badge bg-secondary">${p.municipio || 'Angra dos Reis'} - ${p.uf || 'RJ'}</span>
                                                 </div>

                                                 <h6 class="fw-bold mb-1 text-primary">${p.title || 'Ocorrência Aprovada'}</h6>
                                                 <span class="badge bg-danger mb-2">${p.tipologia || 'Deslizamento de Encosta'}</span>
                                                 
                                                 <div class="p-2 mb-2 rounded bg-light border shadow-sm" style="font-size: 10px;">
                                                     <div class="fw-bold text-dark mb-1">📋 Responsável / Declarante:</div>
                                                     <div><strong>Nome:</strong> ${p.responsavel_nome || 'Defesa Civil'}</div>
                                                     <div><strong>Atuação:</strong> <span class="badge bg-dark">${levelName}</span></div>
                                                     ${p.responsavel_cpf && p.responsavel_cpf !== 'N/A' ? `<div><strong>CPF:</strong> ${p.responsavel_cpf}</div>` : ''}
                                                     ${p.telefone_contato ? `<div><strong>Tel/Celular:</strong> ${p.telefone_contato}</div>` : ''}
                                                     ${p.email_contato ? `<div><strong>E-mail:</strong> ${p.email_contato}</div>` : ''}
                                                     <div class="mt-1"><span class="badge bg-secondary font-monospace"><i class="bi bi-hdd-network"></i> IP: ${p.ip_origem || '127.0.0.1'}</span></div>
                                                 </div>

                                                 <!-- Bloco QR Code & Auditoria Blockchain -->
                                                 <div class="p-2 mb-2 rounded bg-white border border-primary-subtle shadow-sm">
                                                     <div class="d-flex align-items-center gap-2">
                                                         ${(p.qrcode_url || p.qrcode_filename) ? `<img src="${p.qrcode_url || '/api/layer/' + p.qrcode_filename}" width="64" height="64" class="rounded border p-0.5 bg-white" alt="QR Code">` : '<div class="badge bg-light text-dark p-2 border">QR Code</div>'}
                                                         <div style="font-size: 10px;">
                                                             <div class="fw-bold text-primary"><i class="bi bi-shield-check text-success"></i> Blockchain Auditável</div>
                                                             <div class="text-muted" style="font-size: 9px;">Rastreie inserção e todas as alterações efetuadas.</div>
                                                             <a href="/blockchain/track/${p.id}" target="_blank" class="btn btn-sm btn-outline-primary py-0.5 px-2 mt-1 fw-bold" style="font-size: 9.5px;">
                                                                 <i class="bi bi-qr-code me-1"></i> Rastrear Histórico
                                                             </a>
                                                         </div>
                                                     </div>
                                                 </div>

                                                 <!-- Botão Gerar / Pré-visualizar Relatório PDF -->
                                                 <button type="button" onclick="previewPdfReport(${p.id})" class="btn btn-sm btn-primary w-100 mb-2 fw-bold text-white shadow-sm">
                                                     📄 Pré-visualizar / Gerar Relatório PDF
                                                 </button>

                                                 <div class="mt-2 mb-2 small"><strong>Descrição:</strong> ${p.description || 'Sem descrição complementar.'}</div>
                                         `;

                                         if (dictAccordionHtml.trim() !== '') {
                                             popupContent += `
                                                 <div class="fw-bold text-dark mb-1 small"><i class="bi bi-journal-text text-primary"></i> Dicionário de Dados Cadastrado:</div>
                                                 <div class="accordion accordion-flush mb-2 border rounded-3 overflow-hidden shadow-sm" id="dictAccordion_${p.id}">
                                                     ${dictAccordionHtml}
                                                 </div>
                                             `;
                                         }

                                         let urls = p.media_urls || [];
                                         if (urls.length === 0 && p.media_url) urls = [p.media_url];

                                         if (urls.length > 0) {
                                             popupContent += `<div class="fw-bold text-dark mb-1 small"><i class="bi bi-images text-success"></i> Mídias do Evento (${urls.length}):</div><div class="d-flex flex-column gap-2 mb-2">`;
                                             urls.forEach(mUrl => {
                                                 let fn = mUrl.toLowerCase();
                                                 if (fn.endsWith('.mp4') || fn.endsWith('.mov') || fn.endsWith('.webm')) {
                                                     popupContent += `<video width="100%" controls src="${mUrl}" class="rounded shadow-sm"></video>`;
                                                 } else {
                                                     popupContent += `<a href="${mUrl}" target="_blank"><img src="${mUrl}" width="100%" class="rounded shadow-sm" style="max-height:180px; object-fit:cover;"></a>`;
                                                 }
                                             });
                                             popupContent += `</div>`;
                                         }

                                         if (p.can_delete) {
                                             popupContent += `
                                                 <form action="/delete_occurrence/${p.id}" method="POST" onsubmit="return confirm('Deseja realmente excluir esta ocorrência do sistema? Esta ação é irreversível.');">
                                                     <button type="submit" class="btn btn-sm btn-outline-danger w-100 mt-1">
                                                         🗑️ Excluir Ocorrência do Sistema
                                                     </button>
                                                 </form>
                                             `;
                                         }

                                         popupContent += `</div>`;
                                         layer.bindPopup(popupContent, { maxWidth: 390 });
                                     }
                                });

                                curadoriaClusterGroup._layerIdKey = 'curadoria';
                                curadoriaClusterGroup.legendHtml = '<span class="legend-gps-blue me-1"><i class="bi bi-geo-alt-fill"></i></span><span>Pontos Curadoria (GPS Azul)</span>';
                                activeLegendItems['curadoria'] = curadoriaClusterGroup.legendHtml;

                                curadoriaClusterGroup.addLayer(geoJsonLayer);
                                map.addLayer(curadoriaClusterGroup);
                                updateDynamicLegend();
                                layerControl.addOverlay(curadoriaClusterGroup, "Pontos de Deslizamento (Curadoria)");
                            }
                        })
                        .catch(err => console.error("Erro ao carregar ocorrências:", err))
                        .finally(() => {
                            this.disabled = false;
                            curadoriaLabel.innerHTML = `<div><strong class="text-white" style="font-size:12px;">Deslizamentos (Curadoria)</strong><br><small class="text-info fw-semibold" style="font-size:10px;">Ocorrências Oficiais (Pinos Azuis)</small></div>`;
                        });
                } else {
                    if (curadoriaClusterGroup) {
                        delete activeLegendItems['curadoria'];
                        updateDynamicLegend();
                        map.removeLayer(curadoriaClusterGroup);
                        layerControl.removeLayer(curadoriaClusterGroup);
                        curadoriaClusterGroup = null;
                    }
                }
            });

            // Ativa automaticamente a Camada de Curadoria ao carregar a página
            curadoriaInput.checked = true;
            curadoriaInput.dispatchEvent(new Event('change'));

            const canvasRenderer = L.canvas({ padding: 0.5 });

            // Agrupamento hierárquico de camadas: Estado do Rio de Janeiro (acima) -> Municípios (ex: Angra dos Reis)
            function resolveLayerGroup(layerData) {
                const fn = (layerData.filename || '').toLowerCase();
                const nm = (layerData.name || '').toLowerCase();
                const cat = (layerData.category || '').toLowerCase();

                // Camadas de abrangência estadual (Estado do Rio de Janeiro)
                if (
                    fn.includes('setores') ||
                    nm.includes('setores') ||
                    nm.includes('(rj)') ||
                    nm.includes('estado do rio') ||
                    cat.includes('estadual')
                ) {
                    return {
                        scope: 'estado',
                        key: 'estado_rj',
                        title: 'Estado do Rio de Janeiro',
                        subtitle: 'Camadas Estaduais',
                        icon: 'bi-globe-americas',
                        iconClass: 'text-info'
                    };
                }

                // Camadas municipais de Angra dos Reis
                if (
                    fn.includes('angra') ||
                    fn.includes('hidrografia') ||
                    fn.includes('areasurbanizadas') ||
                    fn.includes('trechodrenagem') ||
                    fn.includes('zonarisco_pmangra') ||
                    nm.includes('angra') ||
                    nm.includes('pm - ar') ||
                    nm.includes('hidrografia') ||
                    nm.includes('bacia hidrográfica') ||
                    nm.includes('área urbanizada') ||
                    nm.includes('area urbanizada') ||
                    nm.includes('pontos de deslizamento') ||
                    cat.includes('angra')
                ) {
                    return {
                        scope: 'municipio',
                        key: 'mun_angra_dos_reis',
                        title: 'Angra dos Reis',
                        subtitle: 'Município (RJ)',
                        icon: 'bi-geo-alt-fill',
                        iconClass: 'text-warning'
                    };
                }

                return {
                    scope: 'outros',
                    key: 'outros',
                    title: 'Outras Camadas',
                    subtitle: 'Acervo Adicional',
                    icon: 'bi-folder2-open',
                    iconClass: 'text-secondary'
                };
            }

            function createCollapsibleGroup(groupMeta, layerCount) {
                const wrapper = document.createElement('div');
                wrapper.className = 'gis-layer-group';
                wrapper.dataset.groupKey = groupMeta.key;

                const headerBtn = document.createElement('button');
                headerBtn.type = 'button';
                headerBtn.className = 'gis-layer-group-header';
                headerBtn.setAttribute('aria-expanded', 'false');

                const countLabel = layerCount === 1 ? '1 camada' : `${layerCount} camadas`;
                headerBtn.innerHTML = `
                    <div class="d-flex align-items-center gap-2 min-w-0">
                        <i class="bi ${groupMeta.icon} ${groupMeta.iconClass}" style="font-size: 13px; flex-shrink: 0;"></i>
                        <div class="min-w-0">
                            <div class="fw-bold text-white text-truncate" style="font-size: 11.5px; line-height: 1.2;">${groupMeta.title}</div>
                            <small class="text-white-50" style="font-size: 9.5px;">${groupMeta.subtitle} • ${countLabel}</small>
                        </div>
                    </div>
                    <div class="d-flex align-items-center gap-1.5 flex-shrink-0">
                        <span class="badge rounded-pill bg-info text-dark d-none gis-group-active-badge" style="font-size: 9px; padding: 2px 6px;">0</span>
                        <i class="bi bi-chevron-down gis-group-chevron"></i>
                    </div>
                `;

                const body = document.createElement('div');
                body.className = 'gis-layer-group-body';

                headerBtn.addEventListener('click', function() {
                    const isOpen = wrapper.classList.toggle('expanded');
                    headerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                });

                wrapper.appendChild(headerBtn);
                wrapper.appendChild(body);

                const activeBadge = headerBtn.querySelector('.gis-group-active-badge');
                function updateActiveCount() {
                    const activeCount = body.querySelectorAll('input[type="checkbox"]:checked').length;
                    if (activeBadge) {
                        if (activeCount > 0) {
                            activeBadge.textContent = `${activeCount} ativa${activeCount > 1 ? 's' : ''}`;
                            activeBadge.classList.remove('d-none');
                        } else {
                            activeBadge.classList.add('d-none');
                        }
                    }
                }

                return { wrapper, body, updateActiveCount };
            }

            const groupedMap = new Map();
            layers.forEach(layerData => {
                const meta = resolveLayerGroup(layerData);
                if (!groupedMap.has(meta.key)) {
                    groupedMap.set(meta.key, { meta, items: [] });
                }
                groupedMap.get(meta.key).items.push(layerData);
            });

            const estadoGroups = [];
            const municipioGroups = [];
            const outrosGroups = [];
            groupedMap.forEach(entry => {
                if (entry.meta.scope === 'estado') estadoGroups.push(entry);
                else if (entry.meta.scope === 'municipio') municipioGroups.push(entry);
                else outrosGroups.push(entry);
            });
            municipioGroups.sort((a, b) => a.meta.title.localeCompare(b.meta.title, 'pt-BR'));

            const orderedGroups = [];
            estadoGroups.forEach(g => orderedGroups.push({ type: 'group', entry: g }));
            if (municipioGroups.length > 0) {
                orderedGroups.push({ type: 'divider', label: 'Por Município' });
                municipioGroups.forEach(g => orderedGroups.push({ type: 'group', entry: g }));
            }
            if (outrosGroups.length > 0) {
                orderedGroups.push({ type: 'divider', label: 'Acervo Geral' });
                outrosGroups.forEach(g => orderedGroups.push({ type: 'group', entry: g }));
            }

            orderedGroups.forEach(node => {
                if (!layerListDiv) return;
                if (node.type === 'divider') {
                    const divider = document.createElement('div');
                    divider.className = 'gis-layer-divider';
                    divider.innerHTML = `<span>${node.label}</span>`;
                    layerListDiv.appendChild(divider);
                    return;
                }

                const { meta, items } = node.entry;
                const groupUi = createCollapsibleGroup(meta, items.length);
                layerListDiv.appendChild(groupUi.wrapper);

                items.forEach(layerData => {
                    const filename = (layerData.filename || '').toLowerCase();
                    const name = (layerData.name || '').toLowerCase();

                    // Identifica se é a camada de pontos de ocorrência históricos registrados
                    const isRegisteredPoints = filename.includes('pontos') || name.includes('pontos') || name.includes('deslizamento');

                    // Identifica se é camada grande em GeoPackage servida sob demanda por recorte do mapa (BBOX)
                    const isBboxLayer = filename.endsWith('.gpkg');
                    const isSetores = filename.includes('setores') || name.includes('setores');
                    const isZonaRisco = filename.includes('zonarisco') || filename.includes('zona_risco') || name.includes('zonas de risco') || name.includes('zona de risco');

                    // Identifica se é camada de Limite Municipal ou Buffer (LINHA TRACEJADA VERMELHA E SEM PREENCHIMENTO)
                    const isBoundaryOrBuffer = !isRegisteredPoints && !isSetores && !isZonaRisco && (
                        filename === 'angra.geojson' ||
                        filename === 'au_angra_geojson.geojson' ||
                        filename.includes('buffer') ||
                        name.includes('buffer') ||
                        name.includes('limite municipal') ||
                        name === 'angra dos reis'
                    );

                    const div = document.createElement('div');
                    div.className = 'gis-layer-item';
                    
                    const label = document.createElement('label');
                    label.className = 'form-check-label mb-0 cursor-pointer';
                    label.htmlFor = 'layer_' + layerData.id;
                    const defaultLabelHtml = `<div><strong class="text-white" style="font-size:11.5px;">${layerData.name}</strong><br><small class="text-white-50" style="font-size:10px;">${layerData.category}</small></div>`;
                    label.innerHTML = defaultLabelHtml;
                    
                    const input = document.createElement('input');
                    input.className = 'form-check-input ms-2';
                    input.type = 'checkbox';
                    input.id = 'layer_' + layerData.id;
                    
                    div.appendChild(label);
                    div.appendChild(input);
                    groupUi.body.appendChild(div);

                    let geojsonLayer = null;
                    let bboxMoveHandler = null;
                    let bboxDebounce = null;
                    let bboxAbortController = null;

                    function formatSetorPopup(feature, layer) {
                        const p = feature.properties || {};
                        const row = (lbl, val) => {
                            if (val === null || val === undefined || String(val).trim() === '') return '';
                            return `<tr><th class="text-secondary pe-2">${lbl}</th><td class="fw-semibold">${val}</td></tr>`;
                        };
                        const html = `
                            <div style="max-width: 300px; font-size: 11px;">
                                <div class="fw-bold text-primary mb-1"><i class="bi bi-grid-3x3-gap-fill me-1"></i>Setor Censitário 2022 (IBGE)</div>
                                <table class="table table-sm table-striped mb-0" style="font-size: 10.5px;">
                                    <tbody>
                                        ${row('Cód. Setor', p.CD_SETOR)}
                                        ${row('Município', p.NM_MUN)}
                                        ${row('UF', p.NM_UF)}
                                        ${row('Distrito', p.NM_DIST)}
                                        ${row('Subdistrito', p.NM_SUBDIST)}
                                        ${row('Bairro', p.NM_BAIRRO)}
                                        ${row('Situação', p.SITUACAO)}
                                        ${row('Favela / Com. Urbana', p.NM_FCU)}
                                        ${row('Aglomerado', p.NM_AGLOM)}
                                        ${row('Área (km²)', p.AREA_KM2)}
                                    </tbody>
                                </table>
                            </div>
                        `;
                        layer.bindPopup(html, { maxWidth: 320 });
                    }

                    function escapeHtml(value) {
                        return String(value)
                            .replace(/&/g, '&amp;')
                            .replace(/</g, '&lt;')
                            .replace(/>/g, '&gt;')
                            .replace(/"/g, '&quot;')
                            .replace(/'/g, '&#39;');
                    }

                    function getZonaRiscoStyle(feature) {
                        const p = (feature && feature.properties) || {};
                        const grau = String(p.Grau_risco || p.grau_risco || '').trim().toUpperCase();
                        const risco = String(p.Risco || p.risco || '').trim().toLowerCase();

                        if (grau === 'R4' || risco.includes('muito alto')) {
                            return {
                                color: '#B91C1C',
                                weight: 1.8,
                                opacity: 0.95,
                                fillColor: '#EF4444',
                                fillOpacity: 0.50
                            };
                        }
                        if (grau === 'R3' || risco.includes('alto')) {
                            return {
                                color: '#C2410C',
                                weight: 1.5,
                                opacity: 0.92,
                                fillColor: '#F97316',
                                fillOpacity: 0.44
                            };
                        }
                        if (grau === 'R2' || risco.includes('médio') || risco.includes('medio')) {
                            return {
                                color: '#A16207',
                                weight: 1.4,
                                opacity: 0.9,
                                fillColor: '#FACC15',
                                fillOpacity: 0.40
                            };
                        }
                        return {
                            color: '#15803D',
                            weight: 1.4,
                            opacity: 0.9,
                            fillColor: '#22C55E',
                            fillOpacity: 0.35
                        };
                    }

                    function formatZonaRiscoPopup(feature, layer) {
                        const p = (feature && feature.properties) || {};
                        const grau = String(p.Grau_risco || p.grau_risco || '').trim().toUpperCase();
                        const riscoLabel = String(p.Risco || p.risco || '').trim();
                        const isMuitoAlto = grau === 'R4' || riscoLabel.toLowerCase().includes('muito alto');
                        const badgeStyle = isMuitoAlto
                            ? 'background-color:#DC2626;color:#FFFFFF;'
                            : 'background-color:#EA580C;color:#FFFFFF;';
                        const badgeText = [grau, riscoLabel].filter(Boolean).join(' – ') || 'Zona de Risco';

                        const row = (lbl, val) => {
                            if (val === null || val === undefined || String(val).trim() === '') return '';
                            return `<tr><th class="text-secondary pe-2 text-nowrap">${lbl}</th><td class="fw-semibold">${escapeHtml(val)}</td></tr>`;
                        };

                        const html = `
                            <div style="max-width: 320px; font-size: 11px;">
                                <div class="d-flex align-items-center justify-content-between gap-2 mb-1.5">
                                    <span class="fw-bold text-dark"><i class="bi bi-exclamation-triangle-fill text-danger me-1"></i>Zona de Risco</span>
                                    <span class="badge rounded-pill" style="${badgeStyle} font-size: 10px;">${escapeHtml(badgeText)}</span>
                                </div>
                                <table class="table table-sm table-striped mb-0" style="font-size: 10.5px;">
                                    <tbody>
                                        ${row('Setor', p.Setor)}
                                        ${row('Bairro', p.Bairro)}
                                        ${row('Tipologia', p.Tipologia)}
                                        ${row('Processo', p.Tipolo_g1)}
                                        ${row('Descrição', p.descri____o)}
                                        ${row('Data do Setor', p.Data_setor)}
                                        ${row('Fonte', p.Fonte)}
                                    </tbody>
                                </table>
                            </div>
                        `;
                        layer.bindPopup(html, { maxWidth: 340 });

                        layer.on('mouseover', function() {
                            this.setStyle({ weight: 2.8, fillOpacity: 0.68 });
                        });
                        layer.on('mouseout', function() {
                            this.setStyle(getZonaRiscoStyle(feature));
                        });
                    }

                    function loadBboxViewport() {
                        if (!geojsonLayer || !input.checked) return;
                        const minZoom = 11;
                        if (map.getZoom() < minZoom) {
                            geojsonLayer.clearLayers();
                            label.innerHTML = `<div><strong class="text-white" style="font-size:11.5px;">${layerData.name}</strong><br><small class="text-warning" style="font-size:9.5px;">Aproxime o zoom (≥ ${minZoom}) p/ visualizar</small></div>`;
                            return;
                        }

                        if (bboxAbortController) {
                            try { bboxAbortController.abort(); } catch (e) {}
                        }
                        bboxAbortController = new AbortController();

                        const b = map.getBounds();
                        const bboxParam = [b.getWest().toFixed(5), b.getSouth().toFixed(5), b.getEast().toFixed(5), b.getNorth().toFixed(5)].join(',');
                        label.innerHTML = `<div><strong class="text-white" style="font-size:11.5px;">${layerData.name}</strong> <span class="spinner-border spinner-border-sm text-info" style="width:10px;height:10px;" role="status"></span><br><small class="text-white-50" style="font-size:10px;">${layerData.category}</small></div>`;

                        fetch(`/api/layer_bbox/${encodeURIComponent(layerData.filename)}?bbox=${encodeURIComponent(bboxParam)}&limit=3500`, { signal: bboxAbortController.signal })
                            .then(res => res.json())
                            .then(data => {
                                if (!geojsonLayer || !input.checked) return;
                                geojsonLayer.clearLayers();
                                const subLayer = L.geoJSON(data, {
                                    renderer: canvasRenderer,
                                    style: function(feature) {
                                        if (isSetores) {
                                            const sit = ((feature.properties && feature.properties.SITUACAO) || '').toLowerCase();
                                            const isRural = sit.includes('rural');
                                            return {
                                                color: isRural ? '#10B981' : '#A855F7',
                                                weight: 1.1,
                                                opacity: 0.85,
                                                fillColor: isRural ? '#10B981' : '#A855F7',
                                                fillOpacity: 0.14
                                            };
                                        }
                                        return { color: '#A855F7', weight: 1.3, opacity: 0.9, fillOpacity: 0.2 };
                                    },
                                    onEachFeature: isSetores ? formatSetorPopup : onEachFeature
                                });
                                geojsonLayer.addLayer(subLayer);

                                if (data && data.truncated) {
                                    label.innerHTML = `<div><strong class="text-white" style="font-size:11.5px;">${layerData.name}</strong><br><small class="text-warning" style="font-size:9.5px;">Exibindo 3.500 de ${data.total_in_bbox} (aproxime o zoom)</small></div>`;
                                } else {
                                    label.innerHTML = defaultLabelHtml;
                                }
                            })
                            .catch(err => {
                                if (err && err.name === 'AbortError') return;
                                console.error('Erro ao carregar recorte de ' + layerData.name, err);
                                label.innerHTML = defaultLabelHtml;
                            });
                    }

                    input.addEventListener('change', function() {
                        groupUi.updateActiveCount();
                        if (this.checked) {
                            if (isBboxLayer) {
                                geojsonLayer = L.featureGroup().addTo(map);
                                geojsonLayer._layerIdKey = 'layer_' + layerData.id;
                                if (isSetores) {
                                    geojsonLayer.legendHtml = '<span class="d-inline-block rounded-1 me-1 border" style="width:12px;height:12px;background:rgba(168,85,247,0.35);border-color:#A855F7 !important;"></span><span>Setores 2022 (Urbano)</span> <span class="d-inline-block rounded-1 ms-2 me-1 border" style="width:12px;height:12px;background:rgba(16,185,129,0.35);border-color:#10B981 !important;"></span><span>(Rural)</span>';
                                } else {
                                    geojsonLayer.legendHtml = '<span class="d-inline-block rounded-circle me-1 border shadow-sm" style="width:14px; height:14px; background-color:#A855F7;"></span><span>' + layerData.name + '</span>';
                                }
                                activeLegendItems[geojsonLayer._layerIdKey] = geojsonLayer.legendHtml;
                                updateDynamicLegend();
                                layerControl.addOverlay(geojsonLayer, layerData.name);

                                bboxMoveHandler = function() {
                                    clearTimeout(bboxDebounce);
                                    bboxDebounce = setTimeout(loadBboxViewport, 250);
                                };
                                map.on('moveend', bboxMoveHandler);
                                loadBboxViewport();
                                return;
                            }

                            this.disabled = true;
                            label.innerHTML += ' <span class="spinner-border spinner-border-sm text-primary" role="status"></span>';

                            fetch('/api/layer/' + layerData.filename)
                                .then(res => res.json())
                                .then(data => {
                                    let layerColor = getRandomColor();
                                    
                                    geojsonLayer = L.geoJSON(data, {
                                        style: function (feature) {
                                            if (isZonaRisco) {
                                                return getZonaRiscoStyle(feature);
                                            }
                                            if (isBoundaryOrBuffer) {
                                                return {
                                                    color: '#DC2626',      // Vermelho forte
                                                    dashArray: '6, 6',     // Linha tracejada
                                                    weight: 2.5,
                                                    opacity: 1,
                                                    fill: false,           // Sem preenchimento
                                                    fillOpacity: 0
                                                };
                                            }
                                            return {
                                                color: layerColor,
                                                weight: 2,
                                                opacity: 0.9,
                                                fillOpacity: 0.35
                                            };
                                        },
                                        pointToLayer: function (feature, latlng) {
                                            if (isRegisteredPoints) {
                                                // SIMBOLOGIA BRANCA (Símbolo GPS Branco) para Pontos de Deslizamento Registrados
                                                return createWhiteGPSMarker(latlng);
                                            }
                                            return L.circleMarker(latlng, {
                                                radius: 5,
                                                fillColor: layerColor,
                                                color: "#000",
                                                weight: 1,
                                                opacity: 1,
                                                fillOpacity: 0.8
                                            });
                                        },
                                        onEachFeature: isZonaRisco ? formatZonaRiscoPopup : onEachFeature
                                    }).addTo(map);
                                    
                                    geojsonLayer._layerIdKey = 'layer_' + layerData.id;
                                    if (isZonaRisco) {
                                        geojsonLayer.legendHtml = `
                                            <div class="w-100">
                                                <div class="fw-semibold text-white mb-1" style="font-size:10.5px;">${layerData.name}</div>
                                                <div class="d-flex align-items-center gap-2 mb-1">
                                                    <span class="d-inline-block rounded-1 border" style="width:12px;height:12px;background:rgba(239,68,68,0.55);border-color:#B91C1C !important;"></span>
                                                    <span style="font-size:10.5px;">R4 – Risco Muito Alto</span>
                                                </div>
                                                <div class="d-flex align-items-center gap-2">
                                                    <span class="d-inline-block rounded-1 border" style="width:12px;height:12px;background:rgba(249,115,22,0.50);border-color:#C2410C !important;"></span>
                                                    <span style="font-size:10.5px;">R3 – Risco Alto</span>
                                                </div>
                                            </div>
                                        `;
                                    } else if (isRegisteredPoints) {
                                        geojsonLayer.legendHtml = '<span class="legend-gps-white me-1"><i class="bi bi-geo-alt-fill"></i></span><span>' + layerData.name + ' (GPS Branco)</span>';
                                    } else if (isBoundaryOrBuffer) {
                                        geojsonLayer.legendHtml = '<span class="legend-line-dashed-red me-1"></span><span>' + layerData.name + ' (Tracejado Vermelho)</span>';
                                    } else {
                                        geojsonLayer.legendHtml = '<span class="d-inline-block rounded-circle me-1 border shadow-sm" style="width:14px; height:14px; background-color:' + layerColor + ';"></span><span>' + layerData.name + '</span>';
                                    }

                                    activeLegendItems[geojsonLayer._layerIdKey] = geojsonLayer.legendHtml;
                                    updateDynamicLegend();

                                    layerControl.addOverlay(geojsonLayer, layerData.name);
                                    
                                    if(filename === 'angra.geojson' || filename.includes('angra')) {
                                        try { map.fitBounds(geojsonLayer.getBounds()); } catch(e){}
                                    }
                                })
                                .catch(err => {
                                    console.error('Erro ao carregar ' + layerData.name, err);
                                })
                                .finally(() => {
                                    this.disabled = false;
                                    label.innerHTML = defaultLabelHtml;
                                });
                        } else {
                            if (bboxMoveHandler) {
                                map.off('moveend', bboxMoveHandler);
                                bboxMoveHandler = null;
                            }
                            if (bboxAbortController) {
                                try { bboxAbortController.abort(); } catch (e) {}
                                bboxAbortController = null;
                            }
                            label.innerHTML = defaultLabelHtml;
                            if (geojsonLayer) {
                                if (geojsonLayer._layerIdKey) {
                                    delete activeLegendItems[geojsonLayer._layerIdKey];
                                    updateDynamicLegend();
                                }
                                map.removeLayer(geojsonLayer);
                                layerControl.removeLayer(geojsonLayer);
                                geojsonLayer = null;
                            }
                        }
                    });
                });
            });
        })
        .catch(err => console.error("Erro ao buscar camadas:", err));

    // =========================================================================
    // MONITORAMENTO DE CHUVA: RADAR TEMPO REAL (RAINVIEWER) + GEE ERA5-LAND
    // =========================================================================
    const radarInput = document.getElementById('layer_rain_radar');
    const radarStatusLabel = document.getElementById('radarStatusLabel');
    let radarTileLayer = null;
    let radarRefreshInterval = null;

    function loadRadarLayer() {
        if (!radarInput || !radarInput.checked) return;
        if (radarStatusLabel) {
            radarStatusLabel.innerHTML = '<span class="spinner-border spinner-border-sm text-info" style="width:9px;height:9px;"></span> Buscando radar em tempo real...';
        }
        fetch('/api/rain/radar')
            .then(r => r.json())
            .then(data => {
                if (!radarInput.checked) return;
                if (data && data.ok && data.tile_url) {
                    if (radarTileLayer) {
                        map.removeLayer(radarTileLayer);
                        layerControl.removeLayer(radarTileLayer);
                    }
                    radarTileLayer = L.tileLayer(data.tile_url, {
                        opacity: 0.72,
                        maxZoom: 18,
                        maxNativeZoom: 7,
                        zIndex: 450,
                        attribution: '&copy; RainViewer Radar'
                    }).addTo(map);

                    radarTileLayer._layerIdKey = 'rain_radar';
                    radarTileLayer.legendHtml =
                        '<div class="w-100">' +
                            '<div class="d-flex justify-content-between align-items-center mb-1">' +
                                '<span class="fw-semibold text-white"><i class="bi bi-broadcast text-info me-1"></i>Radar: Refletividade (dBZ)</span>' +
                                '<span class="badge bg-info-subtle text-info" style="font-size:8.5px;">' + (data.updated_hhmm || '') + ' BRT</span>' +
                            '</div>' +
                            '<div style="height:9px;border-radius:5px;border:1px solid rgba(255,255,255,0.2);background:linear-gradient(90deg,#88ddee 0%,#00a3e0 22%,#005588 42%,#ffee00 58%,#ffaa00 72%,#c10000 86%,#ff77ff 100%);"></div>' +
                            '<div class="d-flex justify-content-between text-info fw-semibold mt-0.5" style="font-size:8px;"><span>20 dBZ</span><span>30 dBZ</span><span>40 dBZ</span><span>50+ dBZ</span></div>' +
                            '<div class="d-flex justify-content-between text-white-50" style="font-size:8px;"><span>Fraca</span><span>Moderada</span><span>Forte</span><span>Severa</span></div>' +
                            '<div class="text-white-50 mt-0.5" style="font-size:7.5px;opacity:0.85;">Refletividade de radar (dBZ) &ne; medição pluviométrica direta.<br>Fonte: RainViewer (Universal Blue • DECEA/INEA)</div>' +
                        '</div>';
                    activeLegendItems['rain_radar'] = radarTileLayer.legendHtml;
                    updateDynamicLegend();
                    layerControl.addOverlay(radarTileLayer, 'Radar de Chuva (Tempo Real)');

                    if (radarStatusLabel) {
                        radarStatusLabel.innerHTML = `<i class="bi bi-broadcast text-info me-1"></i>${data.updated_hhmm || ''} BRT • Clique na chuva p/ ver o pixel`;
                    }
                } else if (radarStatusLabel) {
                    radarStatusLabel.innerHTML = `<span class="text-warning">${(data && data.error) || 'Radar indisponível no momento.'}</span>`;
                }
            })
            .catch(() => {
                if (radarStatusLabel) {
                    radarStatusLabel.innerHTML = '<span class="text-warning">Erro de conexão com radar.</span>';
                }
            });
    }

    if (radarInput) {
        radarInput.addEventListener('change', function() {
            if (this.checked) {
                loadRadarLayer();
                radarRefreshInterval = setInterval(loadRadarLayer, 300000); // atualiza a cada 5 min
            } else {
                if (radarRefreshInterval) {
                    clearInterval(radarRefreshInterval);
                    radarRefreshInterval = null;
                }
                if (radarTileLayer) {
                    delete activeLegendItems['rain_radar'];
                    updateDynamicLegend();
                    map.removeLayer(radarTileLayer);
                    layerControl.removeLayer(radarTileLayer);
                    radarTileLayer = null;
                }
                if (radarStatusLabel) {
                    radarStatusLabel.textContent = 'Refletividade em tempo real (RainViewer)';
                }
            }
        });
    }

    // --- Camada NASA GPM IMERG V07 via Google Earth Engine ---
    const gpmInput = document.getElementById('layer_rain_gpm');
    const gpmStatusLabel = document.getElementById('gpmStatusLabel');
    const gpmControlsBox = document.getElementById('gpmControlsBox');
    const gpmModeSelect = document.getElementById('gpmModeSelect');
    const gpmOpacityRange = document.getElementById('gpmOpacityRange');
    const gpmOpacityVal = document.getElementById('gpmOpacityVal');
    const gpmFeedbackMsg = document.getElementById('gpmFeedbackMsg');

    let gpmTileLayer = null;
    let activeGpmMeta = null;

    function loadGpmLayer() {
        if (!gpmInput || !gpmInput.checked) return;
        const mode = gpmModeSelect ? gpmModeSelect.value : 'latest_30m';

        if (gpmStatusLabel) {
            gpmStatusLabel.innerHTML = '<span class="spinner-border spinner-border-sm text-success" style="width:9px;height:9px;"></span> Processando NASA GPM IMERG V07...';
        }
        if (gpmFeedbackMsg) {
            gpmFeedbackMsg.innerHTML = '<span class="text-info">Consultando NASA/GPM_L3/IMERG_V07 no GEE...</span>';
        }

        fetch(`/api/rain/gpm?mode=${encodeURIComponent(mode)}`)
            .then(r => r.json())
            .then(data => {
                if (!gpmInput.checked) return;
                if (data && data.tile_url) {
                    if (gpmTileLayer) {
                        map.removeLayer(gpmTileLayer);
                        layerControl.removeLayer(gpmTileLayer);
                    }
                    const opacity = gpmOpacityRange ? parseFloat(gpmOpacityRange.value) : 0.7;
                    gpmTileLayer = L.tileLayer(data.tile_url, {
                        opacity: opacity,
                        maxZoom: 18,
                        zIndex: 445,
                        attribution: '&copy; NASA/JAXA GPM IMERG V07 (GEE)'
                    }).addTo(map);

                    activeGpmMeta = data;
                    const unit = data.unit || 'mm/h';
                    const minV = data.min_val || 0.2;
                    const maxV = data.max_val || 30;
                    const modeTag = (data.mode === 'latest_30m') ? `${data.end_hhmm} BRT` : `${data.hours}h até ${data.end_hhmm}`;

                    gpmTileLayer._layerIdKey = 'rain_gpm';
                    gpmTileLayer.legendHtml =
                        '<div class="w-100">' +
                            '<div class="d-flex justify-content-between align-items-center mb-1">' +
                                '<span class="fw-semibold text-white"><i class="bi bi-globe-americas text-success me-1"></i>NASA GPM IMERG V07</span>' +
                                `<span class="badge bg-success-subtle text-success" style="font-size:8.5px;">${modeTag}</span>` +
                            '</div>' +
                            '<div style="height:9px;border-radius:5px;border:1px solid rgba(255,255,255,0.2);background:linear-gradient(90deg,#cffafe,#38bdf8,#0284c7,#22c55e,#eab308,#f97316,#ef4444,#a855f7);"></div>' +
                            `<div class="d-flex justify-content-between text-white-50 mt-0.5" style="font-size:8.5px;"><span>${minV} ${unit}</span><span>${Math.round(maxV/3)} ${unit}</span><span>${Math.round(2*maxV/3)} ${unit}</span><span>${maxV}+ ${unit}</span></div>` +
                            '<div class="text-white-50 mt-0.5" style="font-size:7.5px;opacity:0.8;">Fonte: NASA/GPM_L3/IMERG_V07 (~11 km, GEE)</div>' +
                        '</div>';
                    activeLegendItems['rain_gpm'] = gpmTileLayer.legendHtml;
                    updateDynamicLegend();
                    layerControl.addOverlay(gpmTileLayer, 'NASA GPM IMERG V07 (GEE)');

                    if (gpmStatusLabel) {
                        gpmStatusLabel.innerHTML = `<span class="text-success">${modeTag} (${unit})</span>`;
                    }
                    if (gpmFeedbackMsg) {
                        gpmFeedbackMsg.innerHTML = `<span class="text-success"><i class="bi bi-check-circle-fill me-1"></i>Ativo! Clique no mapa para ler o valor exato (${unit}).</span>`;
                    }
                } else {
                    activeGpmMeta = null;
                    const errMsg = (data && data.error) ? data.error : 'Google Earth Engine não configurado.';
                    if (gpmStatusLabel) {
                        gpmStatusLabel.innerHTML = '<span class="text-warning">Aguardando chave GEE</span>';
                    }
                    if (gpmFeedbackMsg) {
                        gpmFeedbackMsg.innerHTML = `<span class="text-warning"><i class="bi bi-exclamation-triangle-fill me-1"></i>${errMsg}</span>`;
                    }
                }
            })
            .catch(() => {
                if (gpmFeedbackMsg) {
                    gpmFeedbackMsg.innerHTML = '<span class="text-danger">Falha ao conectar à API NASA GPM (GEE).</span>';
                }
            });
    }

    if (gpmInput) {
        gpmInput.addEventListener('change', function() {
            if (this.checked) {
                if (gpmControlsBox) gpmControlsBox.classList.remove('d-none');
                loadGpmLayer();
            } else {
                if (gpmControlsBox) gpmControlsBox.classList.add('d-none');
                activeGpmMeta = null;
                if (gpmTileLayer) {
                    delete activeLegendItems['rain_gpm'];
                    updateDynamicLegend();
                    map.removeLayer(gpmTileLayer);
                    layerControl.removeLayer(gpmTileLayer);
                    gpmTileLayer = null;
                }
                if (gpmStatusLabel) {
                    gpmStatusLabel.textContent = 'Satélite NASA/JAXA — mm/h e acumulado';
                }
                if (gpmFeedbackMsg) gpmFeedbackMsg.innerHTML = '';
            }
        });
    }

    if (gpmModeSelect) {
        gpmModeSelect.addEventListener('change', loadGpmLayer);
    }

    if (gpmOpacityRange) {
        gpmOpacityRange.addEventListener('input', function() {
            const val = parseFloat(this.value);
            if (gpmOpacityVal) gpmOpacityVal.textContent = Math.round(val * 100) + '%';
            if (gpmTileLayer) gpmTileLayer.setOpacity(val);
        });
    }

    // --- Camada ERA5-Land via Google Earth Engine ---
    const era5Input = document.getElementById('layer_rain_era5');
    const era5StatusLabel = document.getElementById('era5StatusLabel');
    const era5ControlsBox = document.getElementById('era5ControlsBox');
    const era5ModeSelect = document.getElementById('era5ModeSelect');
    const era5CustomDates = document.getElementById('era5CustomDates');
    const era5StartDate = document.getElementById('era5StartDate');
    const era5EndDate = document.getElementById('era5EndDate');
    const btnReloadEra5 = document.getElementById('btnReloadEra5');
    const era5OpacityRange = document.getElementById('era5OpacityRange');
    const era5OpacityVal = document.getElementById('era5OpacityVal');
    const era5FeedbackMsg = document.getElementById('era5FeedbackMsg');

    let era5TileLayer = null;
    let activeEra5Meta = null;

    function fmtBrDate(isoStr) {
        if (!isoStr || !isoStr.includes('-')) return isoStr || '';
        const p = isoStr.split('-');
        return `${p[2]}/${p[1]}/${p[0]}`;
    }

    function loadEra5Layer() {
        if (!era5Input || !era5Input.checked) return;
        const mode = era5ModeSelect ? era5ModeSelect.value : 'latest_5d';
        let qs = `mode=${encodeURIComponent(mode)}`;
        if (mode === 'custom') {
            const sVal = era5StartDate ? era5StartDate.value : '';
            const eVal = era5EndDate ? era5EndDate.value : '';
            if (!sVal || !eVal) {
                if (era5FeedbackMsg) {
                    era5FeedbackMsg.innerHTML = '<span class="text-warning">Selecione as datas de início e fim e clique em Carregar.</span>';
                }
                return;
            }
            qs += `&start_date=${encodeURIComponent(sVal)}&end_date=${encodeURIComponent(eVal)}`;
        }

        if (era5StatusLabel) {
            era5StatusLabel.innerHTML = '<span class="spinner-border spinner-border-sm text-info" style="width:9px;height:9px;"></span> Processando ERA5-Land no GEE...';
        }
        if (era5FeedbackMsg) {
            era5FeedbackMsg.innerHTML = '<span class="text-info">Consultando Google Earth Engine...</span>';
        }

        fetch(`/api/rain/era5?${qs}`)
            .then(r => r.json())
            .then(data => {
                if (!era5Input.checked) return;
                if (data && data.tile_url) {
                    if (era5TileLayer) {
                        map.removeLayer(era5TileLayer);
                        layerControl.removeLayer(era5TileLayer);
                    }
                    const opacity = era5OpacityRange ? parseFloat(era5OpacityRange.value) : 0.7;
                    era5TileLayer = L.tileLayer(data.tile_url, {
                        opacity: opacity,
                        maxZoom: 18,
                        zIndex: 440,
                        attribution: '&copy; ECMWF ERA5-Land / Google Earth Engine'
                    }).addTo(map);

                    activeEra5Meta = data;
                    const pStart = fmtBrDate(data.period_start);
                    const pEnd = fmtBrDate(data.period_end);
                    const maxMm = data.max_mm || 200;

                    era5TileLayer._layerIdKey = 'rain_era5';
                    era5TileLayer.legendHtml =
                        '<div class="w-100">' +
                            '<div class="d-flex justify-content-between align-items-center mb-1">' +
                                '<span class="fw-semibold text-white"><i class="bi bi-cloud-rain-fill text-info me-1"></i>ERA5-Land (GEE)</span>' +
                                `<span class="badge bg-primary-subtle text-info" style="font-size:8.5px;">${pStart}–${pEnd}</span>` +
                            '</div>' +
                            '<div style="height:9px;border-radius:5px;border:1px solid rgba(255,255,255,0.2);background:linear-gradient(90deg,#e0f2fe,#7dd3fc,#38bdf8,#0284c7,#1d4ed8,#7c3aed,#db2777,#dc2626);"></div>' +
                            `<div class="d-flex justify-content-between text-white-50 mt-0.5" style="font-size:8.5px;"><span>0,5 mm</span><span>${Math.round(maxMm/4)} mm</span><span>${Math.round(maxMm/2)} mm</span><span>${maxMm}+ mm</span></div>` +
                            '<div class="text-white-50 mt-0.5" style="font-size:7.5px;opacity:0.8;">Fonte: ECMWF/ERA5_LAND/DAILY_AGGR (~9 km, GEE)</div>' +
                        '</div>';
                    activeLegendItems['rain_era5'] = era5TileLayer.legendHtml;
                    updateDynamicLegend();
                    layerControl.addOverlay(era5TileLayer, 'Chuva Reanálise ERA5-Land (GEE)');

                    if (era5StatusLabel) {
                        era5StatusLabel.innerHTML = `<span class="text-info">${pStart} a ${pEnd} (${data.days}d)</span>`;
                    }
                    if (era5FeedbackMsg) {
                        era5FeedbackMsg.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill me-1"></i>Ativo! Clique em qualquer ponto do mapa para ler o acumulado em mm.</span>';
                    }
                } else {
                    activeEra5Meta = null;
                    const errMsg = (data && data.error) ? data.error : 'Google Earth Engine não configurado.';
                    if (era5StatusLabel) {
                        era5StatusLabel.innerHTML = '<span class="text-warning">Aguardando chave GEE</span>';
                    }
                    if (era5FeedbackMsg) {
                        era5FeedbackMsg.innerHTML = `<span class="text-warning"><i class="bi bi-exclamation-triangle-fill me-1"></i>${errMsg}</span>`;
                    }
                }
            })
            .catch(() => {
                if (era5FeedbackMsg) {
                    era5FeedbackMsg.innerHTML = '<span class="text-danger">Falha ao conectar à API do GEE.</span>';
                }
            });
    }

    if (era5Input) {
        era5Input.addEventListener('change', function() {
            if (this.checked) {
                if (era5ControlsBox) era5ControlsBox.classList.remove('d-none');
                loadEra5Layer();
            } else {
                if (era5ControlsBox) era5ControlsBox.classList.add('d-none');
                activeEra5Meta = null;
                if (era5TileLayer) {
                    delete activeLegendItems['rain_era5'];
                    updateDynamicLegend();
                    map.removeLayer(era5TileLayer);
                    layerControl.removeLayer(era5TileLayer);
                    era5TileLayer = null;
                }
                if (era5StatusLabel) {
                    era5StatusLabel.textContent = 'ECMWF / Google Earth Engine (mm)';
                }
                if (era5FeedbackMsg) era5FeedbackMsg.innerHTML = '';
            }
        });
    }

    if (era5ModeSelect) {
        era5ModeSelect.addEventListener('change', function() {
            if (era5CustomDates) {
                if (this.value === 'custom') {
                    era5CustomDates.classList.remove('d-none');
                } else {
                    era5CustomDates.classList.add('d-none');
                    loadEra5Layer();
                }
            }
        });
    }

    if (btnReloadEra5) {
        btnReloadEra5.addEventListener('click', loadEra5Layer);
    }

    if (era5OpacityRange) {
        era5OpacityRange.addEventListener('input', function() {
            const val = parseFloat(this.value);
            if (era5OpacityVal) era5OpacityVal.textContent = Math.round(val * 100) + '%';
            if (era5TileLayer) era5TileLayer.setOpacity(val);
        });
    }

    // Clique no mapa para inspecionar o pixel de precipitação em QUALQUER camada de chuva ativa
    // (Radar dBZ, NASA GPM IMERG V07 e/ou ECMWF ERA5-Land)
    function updateMapRainCursor() {
        const mapEl = document.getElementById('map');
        if (!mapEl) return;
        const anyRainActive = !!(
            (radarInput && radarInput.checked)
            || (gpmInput && gpmInput.checked && activeGpmMeta)
            || (era5Input && era5Input.checked && activeEra5Meta)
        );
        mapEl.style.cursor = anyRainActive ? 'crosshair' : '';
    }

    if (radarInput) radarInput.addEventListener('change', updateMapRainCursor);
    if (gpmInput) gpmInput.addEventListener('change', updateMapRainCursor);
    if (era5Input) era5Input.addEventListener('change', updateMapRainCursor);

    map.on('click', function(e) {
        const useRadar = !!(radarInput && radarInput.checked);
        const useGpm = !!(activeGpmMeta && gpmInput && gpmInput.checked);
        const useEra5 = !!(activeEra5Meta && era5Input && era5Input.checked);
        if (!useRadar && !useGpm && !useEra5) return;

        const lat = e.latlng.lat.toFixed(5);
        const lng = e.latlng.lng.toFixed(5);
        const popup = L.popup({ maxWidth: 320 })
            .setLatLng(e.latlng)
            .setContent('<div class="small"><span class="spinner-border spinner-border-sm text-primary me-1"></span>Inspecionando pixel de precipitação...</div>')
            .openOn(map);

        const reqs = [];
        if (useRadar) {
            reqs.push(
                fetch(`/api/rain/radar/point?lat=${lat}&lng=${lng}`)
                    .then(r => r.json())
                    .then(res => ({ kind: 'radar', res }))
                    .catch(() => ({ kind: 'radar', res: { ok: false, error: 'Erro ao ler pixel do radar.' } }))
            );
        }
        if (useGpm) {
            reqs.push(
                fetch(`/api/rain/gpm/point?lat=${lat}&lng=${lng}&mode=${encodeURIComponent(activeGpmMeta.mode)}&start_iso=${encodeURIComponent(activeGpmMeta.start_iso)}&end_iso=${encodeURIComponent(activeGpmMeta.end_iso)}`)
                    .then(r => r.json())
                    .then(res => ({ kind: 'gpm', res }))
                    .catch(() => ({ kind: 'gpm', res: { error: 'Erro na consulta GPM.' } }))
            );
        }
        if (useEra5) {
            reqs.push(
                fetch(`/api/rain/era5/point?lat=${lat}&lng=${lng}&start_date=${encodeURIComponent(activeEra5Meta.period_start)}&end_date=${encodeURIComponent(activeEra5Meta.period_end)}`)
                    .then(r => r.json())
                    .then(res => ({ kind: 'era5', res }))
                    .catch(() => ({ kind: 'era5', res: { error: 'Erro na consulta ERA5-Land.' } }))
            );
        }

        Promise.all(reqs).then(results => {
            let html = '<div style="font-size:11.5px; min-width: 230px;">';
            html += '<div class="fw-bold text-dark border-bottom pb-1 mb-2"><i class="bi bi-crosshair text-primary me-1"></i>Inspeção de Pixel — Chuva</div>';

            results.forEach(item => {
                if (item.kind === 'radar') {
                    const r = item.res;
                    html += '<div class="mb-2 p-2 rounded-2 bg-light border">';
                    html += '<div class="fw-bold text-info-emphasis mb-1.5"><i class="bi bi-broadcast text-info me-1"></i>Radar Meteorológico (Tempo Real)</div>';
                    if (r && r.ok) {
                        if (r.has_rain) {
                            const swatch = `<span class="d-inline-block rounded-1 border me-1 align-middle" style="width:11px;height:11px;background:${r.pixel_hex || r.badge_color};"></span>`;
                            html += '<div class="d-flex flex-column gap-1.5">';
                            // Produto 1: Refletividade do radar (dBZ)
                            html += '<div class="p-1.5 rounded bg-body border">';
                            html += '<div class="text-uppercase text-muted fw-bold" style="font-size:8.5px;letter-spacing:0.4px;">1. Refletividade do Radar (dBZ)</div>';
                            html += `<div class="d-flex align-items-center justify-content-between mt-0.5"><span class="badge text-white" style="background-color:${r.badge_color || '#0284c7'};font-size:12px;">~${r.dbz} dBZ</span><span class="font-monospace text-muted" style="font-size:9px;">${swatch}${r.pixel_rgba_hex || ''} (Δ=${r.rgba_delta})</span></div>`;
                            html += '</div>';
                            // Produto 2: Classificação qualitativa
                            html += '<div class="p-1.5 rounded bg-body border">';
                            html += '<div class="text-uppercase text-muted fw-bold" style="font-size:8.5px;letter-spacing:0.4px;">2. Classificação Qualitativa</div>';
                            html += `<div class="fw-bold text-dark mt-0.5" style="font-size:11px;">${r.classification}</div>`;
                            html += '</div>';
                            // Produto 3: Intensidade estimada (empírica, não pluviométrica)
                            html += '<div class="p-1.5 rounded bg-body border">';
                            html += '<div class="text-uppercase text-muted fw-bold" style="font-size:8.5px;letter-spacing:0.4px;">3. Intensidade Estimada (Empírica)</div>';
                            html += `<div class="fw-bold text-primary mt-0.5" style="font-size:11px;">${r.ref_mmh_label || ('~' + r.ref_mmh + ' mm/h')}</div>`;
                            html += '<div class="text-muted fst-italic" style="font-size:8.5px;">Estimativa via relação Z–R (Marshall–Palmer) &ne; medição pluviométrica direta.</div>';
                            html += '</div>';
                            html += '</div>';
                            html += `<div class="text-muted mt-1.5" style="font-size:9px;"><i class="bi bi-check2-circle text-success me-1"></i>${r.match_quality || ''} (${r.palette_source === 'rainviewer_official_csv' ? 'Tabela CSV oficial RainViewer' : 'Tabela calibrada Universal Blue'})</div>`;
                        } else {
                            html += `<div class="small text-secondary fw-semibold"><i class="bi bi-cloud-sun me-1"></i>${r.classification}</div>`;
                        }
                        html += `<div class="text-muted mt-1" style="font-size:9.5px;">Atualizado: ${r.updated_brt || ''}</div>`;
                        html += `<div class="text-muted font-monospace" style="font-size:9px;">Amostragem nativa: ${r.tile_info || ''} (smooth=0, sem reamostragem)</div>`;
                        html += `<div class="text-muted" style="font-size:8.5px;">Fonte: ${r.source || 'RainViewer'}</div>`;
                    } else {
                        html += `<div class="small text-warning">${(r && r.error) || 'Indisponível'}</div>`;
                    }
                    html += '</div>';
                }
                if (item.kind === 'gpm') {
                    const r = item.res;
                    html += '<div class="mb-2 p-2 rounded-2 bg-light border">';
                    html += '<div class="fw-bold text-success mb-1"><i class="bi bi-globe-americas me-1"></i>NASA GPM IMERG V07 (GEE)</div>';
                    if (r && typeof r.value !== 'undefined') {
                        const lbl = r.mode === 'latest_30m' ? 'Taxa do Pixel' : `Acumulado (${activeGpmMeta.hours}h)`;
                        html += `<div><strong>${lbl}:</strong> <span class="badge bg-success fs-6">${r.value} ${r.unit}</span></div>`;
                        html += `<div class="text-muted mt-1" style="font-size:10px;">Ref.: ${activeGpmMeta.end_brt} • Res.: ~11 km</div>`;
                    } else {
                        html += `<div class="small text-warning">${(r && r.error) || 'Indisponível'}</div>`;
                    }
                    html += '</div>';
                }
                if (item.kind === 'era5') {
                    const r = item.res;
                    html += '<div class="mb-2 p-2 rounded-2 bg-light border">';
                    html += '<div class="fw-bold text-primary mb-1"><i class="bi bi-cloud-rain-heavy-fill me-1"></i>ECMWF ERA5-Land (GEE)</div>';
                    if (r && typeof r.precipitation_mm !== 'undefined') {
                        html += `<div><strong>Acumulado do Pixel:</strong> <span class="badge bg-primary fs-6">${r.precipitation_mm} mm</span></div>`;
                        html += `<div class="text-muted mt-1" style="font-size:10px;">Período: ${fmtBrDate(r.period_start)} a ${fmtBrDate(r.period_end)} • Res.: ~9 km</div>`;
                    } else {
                        html += `<div class="small text-warning">${(r && r.error) || 'Indisponível'}</div>`;
                    }
                    html += '</div>';
                }
            });
            html += `<div class="text-muted font-monospace" style="font-size:9.5px;"><i class="bi bi-geo-alt me-1"></i>WGS84: ${lat}, ${lng}</div></div>`;
            popup.setContent(html);
        });
    });

});

window.previewPdfReport = function(pointId) {
    const pdfUrl = `/api/occurrence/${pointId}/pdf`;
    const frame = document.getElementById('pdfPreviewFrame');
    const dlBtn = document.getElementById('btnDownloadPdfModal');
    if (frame) {
        frame.src = pdfUrl;
    }
    if (dlBtn) {
        dlBtn.href = pdfUrl;
    }
    const modalEl = document.getElementById('modalPdfPreview');
    if (modalEl) {
        const modal = new bootstrap.Modal(modalEl);
        modal.show();
    } else {
        window.open(pdfUrl, '_blank');
    }
};

