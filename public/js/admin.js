const socket = io();

// Глобальные переменные
let allPlayers = [];
let allLogs = [];
let allEnemies = [];
let currentFilter = 'all';
let selectedPlayerId = null;
let currentModalType = null; // 'item', 'ability', 'passive'
let selectedPlayersForRest = new Set();

// Проверка прав админа
if (!localStorage.getItem('isAdmin')) {
    window.location.href = '/';
} else {
    socket.emit('pageInfo', 'admin');
    socket.emit('adminAuth');
}

function closePlayerModal() {
    document.getElementById('playerModal').classList.remove('active');
    selectedPlayerId = null;
    currentModalType = null;
}

// Функция закрытия всех модальных окон
function closeAllModals() {
    document.querySelectorAll('.modal').forEach(modal => {
        modal.classList.remove('active');
    });
    selectedPlayerId = null;
    currentModalType = null;
}

function closeAddItemModal() {
    document.getElementById('addItemModal').classList.remove('active');
    document.getElementById('addItemForm').reset();
}

// ===== ОБРАБОТКА ИГРОКОВ =====
function handlePlayersUpdate(players) {
    allPlayers = players;
    updatePlayersList(players);
    updateCounters();
    
    // Если открыто модальное окно игрока, обновляем его
    if (selectedPlayerId) {
        const player = players.find(p => p.id === selectedPlayerId);
        if (player) {
            updatePlayerModal(player);
        }
    }
}

// Функция для обновления карточек игроков с чекбоксами
function updatePlayersList(players) {
    const container = document.getElementById('playersList');
    if (!container) return;
    
    container.innerHTML = '';
    
    const searchTerm = document.getElementById('playerSearch')?.value.toLowerCase() || '';
    const filteredPlayers = players.filter(player => 
        player.name.toLowerCase().includes(searchTerm)
    );
    
    filteredPlayers.forEach(player => {
        let avatarColor = player.avatarColor || (player.gender === 'male' ? '#4cc9f0' : '#f72585');
        const isSelected = selectedPlayersForRest.has(player.id);
        
        // Вычисляем суммарные характеристики с эффектами
        const totalStats = calculateTotalStats(player);
        
        const card = document.createElement('div');
        card.className = `player-card ${player.sessionId ? 'online' : ''} ${isSelected ? 'selected' : ''}`;
        card.setAttribute('data-player-id', player.id);
        card.innerHTML = `
            <div class="online-indicator ${player.sessionId ? '' : 'offline'}"></div>
            <div class="player-select">
                <input type="checkbox" id="select-${player.id}" 
                       ${isSelected ? 'checked' : ''}
                       onchange="togglePlayerSelection('${player.id}')">
            </div>
            <div class="player-avatar-large" style="background-color: ${avatarColor}">
                ${player.name.charAt(0).toUpperCase()}
            </div>
            <h3>${player.name}</h3>
            <div class="player-meta">
                <span>${player.gender === 'male' ? '♂' : '♀'}</span>
                <span>HP: ${player.hp}/${player.maxHp}</span>
                <span>🛡️ ${totalStats.armor}</span>
                <span>💤 ${player.restCount || 0}/2</span>
            </div>
            <div class="player-stats-grid">
                <div class="stat-item">
                    <div class="stat-label" style="color: #f87171;">STR</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.str, player.stats?.str || 10)}</div>
                </div>
                <div class="stat-item">
                    <div class="stat-label" style="color: #60a5fa;">DEX</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.dex, player.stats?.dex || 10)}</div>
                </div>
                <div class="stat-item">
                    <div class="stat-label" style="color: #34d399;">CON</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.con, player.stats?.con || 10)}</div>
                </div>
                <div class="stat-item">
                    <div class="stat-label" style="color: #fbbf24;">INT</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.int, player.stats?.int || 10)}</div>
                </div>
                <div class="stat-item">
                    <div class="stat-label" style="color: #a78bfa;">WIS</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.wis, player.stats?.wis || 10)}</div>
                </div>
                <div class="stat-item">
                    <div class="stat-label" style="color: #f472b6;">CHA</div>
                    <div class="stat-value">${formatStatWithEffects(totalStats.cha, player.stats?.cha || 10)}</div>
                </div>
            </div>
            <div class="player-card-footer">
                <small>ID: ${player.id.substring(0, 8)}</small>
            </div>
            <div class="player-card-footer">
                <small>ID: ${player.id.substring(0, 8)}</small>
                ${player.sessionId ? `<button class="disconnect-btn" onclick="disconnectPlayer('${player.id}')">🔌 Отключить</button>` : ''}
            </div>
        `;
        
        card.addEventListener('click', (e) => {
            if (!e.target.closest('.player-select')) {
                openPlayerModal(player.id);
            }
        });
        
        container.appendChild(card);
    });
}

// Функция для форматирования характеристики с эффектами
function formatStatWithEffects(totalStat, baseStat) {
    const diff = totalStat - baseStat;
    if (diff === 0) {
        return totalStat;
    }
    const sign = diff > 0 ? '+' : '';
    return `${totalStat} (${sign}${diff})`;
}

// Функция для расчета суммарных характеристик с учетом эффектов
function calculateTotalStats(player) {
    const baseStats = player.stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    const totalStats = { 
        ...baseStats, 
        armor: player.armor || 10,
        hp: player.hp || 20,
        maxHp: player.maxHp || 20
    };

    // 1) Применяем пассивки (постоянные эффекты)
    if (player.passives && Array.isArray(player.passives)) {
        player.passives.forEach(passive => {
            if (!passive || !passive.effect) return;
            
            // Если эффект в виде строки "armor +5" или "броня +5"
            if (typeof passive.effect === 'string') {
                const effectStr = passive.effect.toLowerCase();
                
                // Ищем числовое значение
                const valueMatch = effectStr.match(/([+-]?\d+)/);
                if (!valueMatch) return;
                const val = parseInt(valueMatch[1], 10);
                
                // Определяем цель эффекта
                if (effectStr.includes('armor') || effectStr.includes('броня') || effectStr.includes('брон')) {
                    totalStats.armor += val;
                } else if (effectStr.includes('str') || effectStr.includes('сила')) {
                    totalStats.str += val;
                } else if (effectStr.includes('dex') || effectStr.includes('ловк')) {
                    totalStats.dex += val;
                } else if (effectStr.includes('con') || effectStr.includes('телосл')) {
                    totalStats.con += val;
                } else if (effectStr.includes('int') || effectStr.includes('интел')) {
                    totalStats.int += val;
                } else if (effectStr.includes('wis') || effectStr.includes('мудр')) {
                    totalStats.wis += val;
                } else if (effectStr.includes('cha') || effectStr.includes('харизм')) {
                    totalStats.cha += val;
                } else if (effectStr.includes('hp') || effectStr.includes('здоровье')) {
                    if (effectStr.includes('max') || effectStr.includes('макс')) {
                        totalStats.maxHp += val;
                    } else {
                        totalStats.hp += val;
                    }
                }
            }
        });
    }

    // 2) Применяем временные эффекты
    if (player.effects && Array.isArray(player.effects)) {
        player.effects.forEach(effect => {
            if (!effect || !effect.target) return;
            const val = Number(effect.value) || 0;
            
            if (effect.target === 'armor') {
                totalStats.armor += val;
            } else if (effect.target === 'hp') {
                totalStats.hp += val;
            } else if (effect.target === 'maxHp') {
                totalStats.maxHp += val;
            } else if (effect.target in totalStats) {
                totalStats[effect.target] += val;
            }
        });
    }

    return totalStats;
}

// Функции для выбора игроков
function togglePlayerSelection(playerId) {
    if (selectedPlayersForRest.has(playerId)) {
        selectedPlayersForRest.delete(playerId);
    } else {
        selectedPlayersForRest.add(playerId);
    }
    
    // Обновляем визуальное состояние карточек
    const card = document.querySelector(`[data-player-id="${playerId}"]`);
    if (card) {
        card.classList.toggle('selected');
    }
    
    updateRestButton();
}

function updateRestButton() {
    const restBtn = document.getElementById('restBtn');
    if (restBtn) {
        if (selectedPlayersForRest.size > 0) {
            restBtn.innerHTML = `💤 Отдых (${selectedPlayersForRest.size})`;
            restBtn.disabled = false;
        } else {
            restBtn.innerHTML = '💤 Отдых';
            restBtn.disabled = false;
        }
    }
}

function updateCounters() {
    const onlineCount = allPlayers.filter(p => p.sessionId).length;
    const totalCount = allPlayers.length;
    const enemiesCount = allEnemies.length;
    
    document.getElementById('onlineCount').textContent = onlineCount;
    document.getElementById('totalCount').textContent = totalCount;
    document.getElementById('enemiesCount').textContent = enemiesCount;
}

// ===== ОБРАБОТКА ЛОГОВ =====
function handleLogsUpdate(logs) {
    allLogs = logs;
    updateLogsList(logs);
}

function updateLogsList(logs) {
    const container = document.getElementById('logsList');
    if (!container) return;

    // Берём последние 100 логов (на сервере уже сохраняется не больше 100)
    const visible = Array.isArray(logs) ? logs.slice(-100) : [];

    // Если вы фильтруете логи по типу — делаем фильтрацию после получения списка
    const filteredLogs = currentFilter === 'all' 
        ? visible 
        : visible.filter(log => log.type === currentFilter);

    container.innerHTML = '';

    filteredLogs.forEach(log => {
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${log.type}`;

        const date = new Date(log.timestamp);
        const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        logEntry.innerHTML = `
            <span class="log-timestamp">[${timeString}]</span>
            <span class="log-message">${log.message}</span>
        `;

        container.appendChild(logEntry);
    });

    // Автоскролл к последним логам (внизу)
    container.scrollTop = container.scrollHeight;
}


// ===== МОДАЛЬНЫЕ ОКНА =====
function setupModals() {
    // Закрытие модальных окон
    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modal = e.target.closest('.modal');
            if (modal) {
                modal.classList.remove('active');
            }
        });
    });
    
    // ESC для закрытия
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAllModals();
        }
    });
    
    // Вкладки в модальном окне игрока
    document.querySelectorAll('.modal-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const tabId = tab.getAttribute('data-tab');
            switchPlayerModalTab(tabId);
        });
    });
    
    // Сохранение изменений игрока
    document.getElementById('savePlayerBtn')?.addEventListener('click', savePlayerChanges);
    
    // Удаление игрока
    document.getElementById('deletePlayerBtn')?.addEventListener('click', deletePlayer);
    
    setupStatButtons();
    
    // Управление HP
    document.querySelectorAll('.hp-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const change = parseInt(e.target.getAttribute('data-change'));
            if (!selectedPlayerId) return;
            
            try {
                const response = await fetch(`/api/player/${selectedPlayerId}/hp/quick`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ amount: change })
                });
                
                const data = await response.json();
                if (data.success) {
                    const hpInput = document.getElementById('modalPlayerHP');
                    if (hpInput) {
                        hpInput.value = data.hp;
                    }
                    showNotification(`HP изменено на ${change > 0 ? '+' : ''}${change}`);
                } else {
                    alert('Ошибка изменения HP: ' + (data.error || 'Неизвестная ошибка'));
                }
            } catch (error) {
                console.error('Ошибка изменения HP:', error);
                alert('Ошибка соединения с сервером');
            }
        });
    });

    // Форма добавления предмета/способности
    document.getElementById('addItemForm')?.addEventListener('submit', handleAddItemForm);
    
    // Кнопка добавления эффекта в форму добавления предмета
    document.getElementById('addEffectBtn')?.addEventListener('click', openAddEffectModal);
    
    // Кнопка сохранения эффекта
    document.getElementById('saveEffectBtn')?.addEventListener('click', saveEffectToForm);
    
    // Кнопка создания врага
    document.getElementById('createEnemySubmit')?.addEventListener('click', createEnemy);
}

function openPlayerModal(playerId) {
    const player = allPlayers.find(p => p.id === playerId);
    if (!player) return;
    
    selectedPlayerId = playerId;
    updatePlayerModal(player);
    document.getElementById('playerModal').classList.add('active');
}

// Функция для открытия модального окна эффектов
function openEffectModal(playerId) {
    if (!playerId) return;
    
    const modal = document.getElementById('addEffectModal');
    const effectForm = document.getElementById('addEffectForm');
    const saveBtn = document.getElementById('saveEffectBtn');
    
    // Сбрасываем форму
    effectForm.reset();
    
    // Сохраняем ID игрока в форме
    effectForm.dataset.playerId = playerId;
    
    // Настраиваем обработчик
    saveBtn.onclick = () => saveEffectForPlayer(playerId);
    
    modal.classList.add('active');
}

// ===== ФУНКЦИИ ДЛЯ ЭФФЕКТОВ =====
function openAddEffectModal() {
    document.getElementById('addEffectModal').classList.add('active');
}

function closeEffectModal() {
    document.getElementById('addEffectModal').classList.remove('active');
}

function saveEffectToForm() {
    const name = document.getElementById('effectName').value.trim();
    const description = document.getElementById('effectDescription').value.trim();
    const target = document.getElementById('effectTarget').value;
    const value = parseInt(document.getElementById('effectValue').value);
    const duration = parseInt(document.getElementById('effectDuration').value);
    
    if (!name || isNaN(value)) {
        alert('Заполните обязательные поля');
        return;
    }
    
    const effectsList = document.getElementById('effectsList');
    const effectId = `effect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const effectElement = document.createElement('div');
    effectElement.className = 'effect-item';
    effectElement.setAttribute('data-effect-id', effectId);
    effectElement.innerHTML = `
        <div class="effect-header">
            <strong>${name}</strong>
            <button type="button" class="delete-effect-btn" onclick="this.parentElement.parentElement.remove()">×</button>
        </div>
        <div class="effect-details">
            <span>Цель: ${getEffectTargetLabel(target)}</span>
            <span>Значение: ${value > 0 ? '+' : ''}${value}</span>
            <span>Длительность: ${duration === 0 ? 'Постоянно' : duration + ' ходов'}</span>
        </div>
        <input type="hidden" name="effect_name[]" value="${name}">
        <input type="hidden" name="effect_description[]" value="${description}">
        <input type="hidden" name="effect_target[]" value="${target}">
        <input type="hidden" name="effect_value[]" value="${value}">
        <input type="hidden" name="effect_duration[]" value="${duration}">
    `;
    
    effectsList.appendChild(effectElement);
    closeEffectModal();
}

function getEffectTargetLabel(target) {
    const labels = {
        'hp': 'Здоровье (HP)',
        'maxHp': 'Макс. здоровье',
        'armor': 'Броня',
        'str': 'Сила (STR)',
        'dex': 'Ловкость (DEX)',
        'con': 'Телосложение (CON)',
        'int': 'Интеллект (INT)',
        'wis': 'Мудрость (WIS)',
        'cha': 'Харизма (CHA)'
    };
    return labels[target] || target;
}

async function saveEffectForPlayer(playerId) {
    const name = document.getElementById('effectName').value.trim();
    const description = document.getElementById('effectDescription').value.trim();
    const target = document.getElementById('effectTarget').value;
    const value = parseInt(document.getElementById('effectValue').value);
    const duration = parseInt(document.getElementById('effectDuration').value);
    
    if (!name || isNaN(value)) {
        alert('Заполните обязательные поля');
        return;
    }
    
    const effect = {
        name,
        description,
        target,
        value,
        duration,
        source: 'admin',
        appliedAt: new Date().toISOString()
    };
    
    try {
        const response = await fetch(`/api/player/${playerId}/effect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(effect)
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Эффект "${name}" добавлен игроку`);
            closeEffectModal();
            // Обновляем данные
            socket.emit('getData');
        } else {
            alert('Ошибка добавления эффекта: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка добавления эффекта:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Обновленная функция для отдыха
async function processRest() {
    if (selectedPlayersForRest.size === 0) {
        alert('Выберите игроков для отдыха');
        return;
    }
    
    const playerIds = Array.from(selectedPlayersForRest);
    
    try {
        const response = await fetch('/api/players/rest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ playerIds })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`${playerIds.length} игроков отдохнули`);
            // Очищаем выбор
            selectedPlayersForRest.clear();
            updateRestButton();
            // Обновляем список игроков
            updatePlayersList(allPlayers);
        } else {
            alert('Ошибка отдыха: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка отдыха:', error);
        alert('Ошибка соединения с сервером');
    }
}

function switchPlayerModalTab(tabId) {
    // Обновляем активные вкладки
    document.querySelectorAll('.modal-tab').forEach(tab => {
        tab.classList.toggle('active', tab.getAttribute('data-tab') === tabId);
    });
    
    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.toggle('active', pane.id === `tab-${tabId}`);
    });
}

// Функции для работы с инвентарем в модальном окне
function updateModalInventoryList(inventory) {
    const container = document.getElementById('modalInventoryList');
    if (!container) return;
    
    container.innerHTML = '';
    
    inventory.forEach(item => {
        const itemElement = document.createElement('div');
        itemElement.className = 'modal-item';
        itemElement.innerHTML = `
            <div class="modal-item-header">
                <h4>${item.name}</h4>
                <button class="delete-item-btn" onclick="deletePlayerItem('${item.id}')">Удалить</button>
            </div>
            <p>${item.description || 'Нет описания'}</p>
            <div class="item-details">
                <span>Количество: ${item.quantity || 1}</span>
                <span>${item.isConsumable ? 'Расходуется' : 'Не расходуется'}</span>
            </div>
            <div class="item-effect">${item.effect || 'Нет эффекта'}</div>
        `;
        
        container.appendChild(itemElement);
    });
    
    if (inventory.length === 0) {
        container.innerHTML = '<div class="empty-state">Инвентарь пуст</div>';
    }
}

function updateModalAbilitiesList(abilities) {
    const container = document.getElementById('modalAbilitiesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    abilities.forEach(ability => {
        const abilityElement = document.createElement('div');
        abilityElement.className = 'modal-item';
        abilityElement.innerHTML = `
            <div class="modal-item-header">
                <h4>${ability.name}</h4>
                <button class="delete-item-btn" onclick="deletePlayerAbility('${ability.id}')">Удалить</button>
            </div>
            <p>${ability.description || 'Нет описания'}</p>
            <div class="item-details">
                <span>КД: ${ability.cooldownCurrent}/${ability.cooldownTotal}</span>
            </div>
            <div class="item-effect">${ability.effect || 'Нет эффекта'}</div>
        `;
        
        container.appendChild(abilityElement);
    });
    
    if (abilities.length === 0) {
        container.innerHTML = '<div class="empty-state">Способностей нет</div>';
    }
}

function updateModalPassivesList(passives) {
    const container = document.getElementById('modalPassivesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    passives.forEach(passive => {
        const passiveElement = document.createElement('div');
        passiveElement.className = 'modal-item';
        passiveElement.innerHTML = `
            <div class="modal-item-header">
                <h4>${passive.name}</h4>
                <button class="delete-item-btn" onclick="deletePlayerPassive('${passive.id}')">Удалить</button>
            </div>
            <p>${passive.description || 'Нет описания'}</p>
            <div class="item-effect">${passive.effect || 'Постоянный эффект'}</div>
        `;
        
        container.appendChild(passiveElement);
    });
    
    if (passives.length === 0) {
        container.innerHTML = '<div class="empty-state">Пассивок нет</div>';
    }
}

function closeAllModals() {
    document.querySelectorAll('.modal').forEach(modal => {
        modal.classList.remove('active');
    });
    selectedPlayerId = null;
    currentModalType = null;
}

// ===== ОБРАБОТЧИКИ СОБЫТИЙ =====
function setupEventListeners() {
    // Кнопка добавления игрока
    document.getElementById('addPlayerBtn')?.addEventListener('click', addNewPlayer);
    
    // Кнопки управления
    document.getElementById('endTurnBtn')?.addEventListener('click', endTurn);
    document.getElementById('endDayBtn')?.addEventListener('click', endDay);
    document.getElementById('restBtn')?.addEventListener('click', processRest);
    
    // Кнопка создания врага
    document.getElementById('createEnemyBtn')?.addEventListener('click', openCreateEnemyModal);
    document.getElementById('createEnemyAdvancedSubmit')?.addEventListener('click', createEnemyAdvanced);
    
    // Кнопки добавления предметов/способностей
    document.getElementById('addItemBtn')?.addEventListener('click', () => openAddModal('item'));
    document.getElementById('addAbilityBtn')?.addEventListener('click', () => openAddModal('ability'));
    document.getElementById('addPassiveBtn')?.addEventListener('click', () => openAddModal('passive'));
    
    // Фильтры логов
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const filter = e.target.getAttribute('data-filter');
            setLogFilter(filter);
        });
    });
    
    // Очистка логов
    document.getElementById('clearLogsBtn')?.addEventListener('click', clearLogs);
    
    // Поиск игроков
    const searchInput = document.getElementById('playerSearch');
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            updatePlayersList(allPlayers);
        });
    }
}

// Функция создания врага
async function createEnemy() {
    const name = document.getElementById('enemyName').value.trim();
    const difficulty = document.getElementById('enemyDifficulty').value;
    
    if (!name) {
        alert('Введите имя врага');
        return;
    }
    
    try {
        const response = await fetch('/api/enemy/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, difficulty })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Враг "${name}" создан`);
            document.getElementById('createEnemyModal').classList.remove('active');
            document.getElementById('enemyName').value = '';
        } else {
            alert('Ошибка создания врага: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка создания врага:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== ОБРАБОТКА ВРАГОВ =====
function handleEnemiesUpdate(enemies) {
    allEnemies = enemies;
    updateEnemiesList(enemies);
    updateCounters();
}

// Функция для обновления списка врагов
function updateEnemiesList(enemies) {
    const container = document.getElementById('enemiesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    enemies.forEach(enemy => {
        const hpPercent = (enemy.hp / enemy.maxHp) * 100;
        const hpColor = hpPercent > 60 ? '#4CAF50' : hpPercent > 30 ? '#FF9800' : '#F44336';
        
        const card = document.createElement('div');
        card.className = 'enemy-card';
        card.innerHTML = `
            <div class="enemy-header">
                <h3>${enemy.name}</h3>
                <span class="enemy-difficulty ${enemy.difficulty}">${getDifficultyLabel(enemy.difficulty)}</span>
            </div>
            <div class="enemy-stats">
                <div class="enemy-hp-container">
                    <div class="enemy-hp-display">
                        <span class="hp-icon">❤️</span>
                        <div class="hp-numbers">
                            <strong>${enemy.hp}/${enemy.maxHp}</strong>
                        </div>
                    </div>
                    <div class="hp-bar" style="margin-top: 5px;">
                        <div class="hp-fill" style="width: ${hpPercent}%; background-color: ${hpColor};"></div>
                    </div>
                </div>
                <div class="enemy-stat">
                    <span>🛡️ Броня: ${enemy.armor}</span>
                </div>
                <div class="enemy-stat">
                    <span>STR: ${enemy.stats?.str || 10}</span>
                </div>
                <div class="enemy-stat">
                    <span>DEX: ${enemy.stats?.dex || 10}</span>
                </div>
                <div class="enemy-stat">
                    <span>CON: ${enemy.stats?.con || 10}</span>
                </div>
            </div>
            <div class="enemy-controls">
                <button class="small-btn damage-btn" onclick="applyDamageToEnemy('${enemy.id}')">⚔️ Нанести урон</button>
                <div class="damage-quick-buttons">
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', -1)">-1</button>
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', -5)">-5</button>
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', -10)">-10</button>
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', 1)">+1</button>
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', 5)">+5</button>
                    <button class="small-btn" onclick="quickChangeEnemyHP('${enemy.id}', 10)">+10</button>
                </div>
                <button class="small-btn edit-btn" onclick="editEnemy('${enemy.id}')">✏️ Редактировать</button>
                <button class="small-btn delete" onclick="deleteEnemy('${enemy.id}')">🗑️ Удалить</button>
            </div>
        `;
        
        container.appendChild(card);
    });
    
    if (enemies.length === 0) {
        container.innerHTML = '<div class="empty-state">Врагов нет</div>';
    }
}

// Вспомогательная функция
function getDifficultyLabel(difficulty) {
    const labels = {
        easy: 'Легкий',
        medium: 'Средний',
        hard: 'Сложный',
        boss: 'Босс'
    };
    return labels[difficulty] || difficulty;
}

// Функция для быстрого изменения HP врага
async function quickChangeEnemyHP(enemyId, amount) {
    try {
        const response = await fetch(`/api/enemy/${enemyId}/hp/quick`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`HP врага изменено на ${amount > 0 ? '+' : ''}${amount}`);
        } else {
            alert('Ошибка изменения HP врага: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка изменения HP врага:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция для удаления врага
async function deleteEnemy(enemyId) {
    if (!confirm('Вы уверены, что хотите удалить этого врага?')) return;
    
    try {
        const response = await fetch(`/api/enemy/${enemyId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Враг удален');
        } else {
            alert('Ошибка удаления врага: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка удаления врага:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция для открытия модального окна создания врага
function openCreateEnemyModal() {
    document.getElementById('createEnemyModal').classList.add('active');
}

// ===== ОСНОВНЫЕ ФУНКЦИИ =====
async function addNewPlayer() {
    const playerCount = allPlayers.filter(p => p.name.startsWith('Игрок')).length + 1;
    const newName = `Игрок${playerCount}`;
    
    try {
        const response = await fetch('/api/player/create', {  // Изменили endpoint
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newName, gender: 'male' })
        });
        
        const data = await response.json();
        if (!data.success) {
            alert('Ошибка создания игрока: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка создания игрока:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== ОБНОВЛЕННАЯ ФУНКЦИЯ СОХРАНЕНИЯ ИГРОКА =====
async function savePlayerChanges() {
    if (!selectedPlayerId) {
        alert('Не выбран игрок для сохранения');
        return;
    }
    
    const player = allPlayers.find(p => p.id === selectedPlayerId);
    if (!player) {
        alert('Игрок не найден. Возможно, он был удален.');
        closeAllModals();
        return;
    }
    
    try {
        const updates = {
            hp: parseInt(document.getElementById('modalPlayerHP').value) || 0,
            maxHp: parseInt(document.getElementById('modalPlayerMaxHP').value) || 0,
            armor: parseInt(document.getElementById('modalPlayerArmor').value) || 0,
            stats: {
                str: parseInt(document.getElementById('modalStatStr').value) || 10,
                dex: parseInt(document.getElementById('modalStatDex').value) || 10,
                con: parseInt(document.getElementById('modalStatCon').value) || 10,
                int: parseInt(document.getElementById('modalStatInt').value) || 10,
                wis: parseInt(document.getElementById('modalStatWis').value) || 10,
                cha: parseInt(document.getElementById('modalStatCha').value) || 10
            }
        };
        
        const response = await fetch(`/api/player/${selectedPlayerId}/update`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updates)
        });
        
        const data = await response.json();
        
        if (data.success) {
            showNotification('Изменения сохранены');
            setTimeout(() => closeAllModals(), 1000);
        } else {
            alert('Ошибка сохранения изменений: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка сохранения:', error);
        alert('Ошибка соединения с сервером');
    }
}

async function deletePlayer() {
    if (!selectedPlayerId) {
        alert('Не выбран игрок для удаления');
        return;
    }
    
    const player = allPlayers.find(p => p.id === selectedPlayerId);
    if (!player) {
        alert('Игрок не найден. Возможно, он уже был удален.');
        closeAllModals();
        return;
    }
    
    if (!confirm(`Вы уверены, что хотите удалить игрока "${player.name}"? Это действие нельзя отменить.`)) {
        return;
    }
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.success) {
            showNotification(`Игрок "${player.name}" удален`);
            closeAllModals();
            selectedPlayerId = null;
        } else {
            alert('Ошибка удаления игрока: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка удаления:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция создания предмета игрока
function createPlayerItem(name, description, effect, quantity = 1, isConsumable = true) {
    return {
        id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description,
        effect: effect || "Нет эффекта",
        quantity,
        isConsumable
    };
}

// Функция создания способности игрока
function createPlayerAbility(name, description, effect, cooldownTotal = 0) {
    return {
        id: `ability_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description,
        effect: effect || "Нет эффекта",
        cooldownTotal,
        cooldownCurrent: 0
    };
}

// Функция создания пассивной способности игрока
function createPlayerPassive(name, description, effect) {
    return {
        id: `passive_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description,
        effect: effect || "Нет эффекта"
    };
}

async function deletePlayerItem(itemId) {
    if (!selectedPlayerId) return;
    
    if (!confirm('Вы уверены, что хотите удалить этот предмет?')) return;
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/inventory/${itemId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Предмет удален');
            const player = allPlayers.find(p => p.id === selectedPlayerId);
            if (player) {
                updatePlayerModal(player);
            }
        } else {
            alert('Ошибка удаления предмета');
        }
    } catch (error) {
        console.error('Ошибка удаления предмета:', error);
        alert('Ошибка соединения с сервером');
    }
}

async function deletePlayerAbility(abilityId) {
    if (!selectedPlayerId) return;
    
    if (!confirm('Вы уверены, что хотите удалить эту способность?')) return;
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/abilities/${abilityId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Способность удалена');
            const player = allPlayers.find(p => p.id === selectedPlayerId);
            if (player) {
                updatePlayerModal(player);
            }
        } else {
            alert('Ошибка удаления способности');
        }
    } catch (error) {
        console.error('Ошибка удаления способности:', error);
        alert('Ошибка соединения с сервером');
    }
}

async function deletePlayerPassive(passiveId) {
    if (!selectedPlayerId) return;
    
    if (!confirm('Вы уверены, что хотите удалить эту пассивку?')) return;
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/passives/${passiveId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Пассивка удалена');
            const player = allPlayers.find(p => p.id === selectedPlayerId);
            if (player) {
                updatePlayerModal(player);
            }
        } else {
            alert('Ошибка удаления пассивки');
        }
    } catch (error) {
        console.error('Ошибка удаления пассивки:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====
function openAddModal(type) {
    if (!selectedPlayerId) return;
    
    currentModalType = type;
    const modal = document.getElementById('addItemModal');
    const title = document.getElementById('addModalTitle');
    const form = document.getElementById('addItemForm');
    
    // Очищаем предыдущие эффекты
    document.getElementById('effectsList').innerHTML = '';
    
    // Настраиваем форму в зависимости от типа
    document.getElementById('addModalPlayerId').value = selectedPlayerId;
    document.getElementById('addModalType').value = type;
    
    switch (type) {
        case 'item':
            title.textContent = 'Добавить предмет';
            document.getElementById('itemQuantityGroup').style.display = 'flex';
            document.getElementById('cooldownGroup').style.display = 'none';
            break;
        case 'ability':
            title.textContent = 'Добавить способность';
            document.getElementById('itemQuantityGroup').style.display = 'none';
            document.getElementById('cooldownGroup').style.display = 'flex';
            break;
        case 'passive':
            title.textContent = 'Добавить пассивку';
            document.getElementById('itemQuantityGroup').style.display = 'none';
            document.getElementById('cooldownGroup').style.display = 'none';
            break;
    }
    
    // Сбрасываем форму
    form.reset();
    modal.classList.add('active');
}

// Обновленная функция обработки формы добавления предмета/способности
async function handleAddItemForm(e) {
    e.preventDefault();
    
    const playerId = document.getElementById('addModalPlayerId').value;
    const type = document.getElementById('addModalType').value;
    
    const name = document.getElementById('itemName').value.trim();
    const description = document.getElementById('itemDescription').value.trim();
    
    if (!name) {
        alert('Введите название');
        return;
    }
    
    // Собираем эффекты
    const effects = [];
    const effectElements = document.querySelectorAll('.effect-item');
    effectElements.forEach(element => {
        const name = element.querySelector('input[name="effect_name[]"]').value;
        const description = element.querySelector('input[name="effect_description[]"]').value;
        const target = element.querySelector('input[name="effect_target[]"]').value;
        const value = parseInt(element.querySelector('input[name="effect_value[]"]').value);
        const duration = parseInt(element.querySelector('input[name="effect_duration[]"]').value);
        
        effects.push({
            name,
            description,
            target,
            value,
            duration
        });
    });
    
    // Формируем эффект для сохранения
    const effectText = effects.length > 0 
        ? effects.map(e => `${getEffectTargetLabel(e.target)} ${e.value > 0 ? '+' : ''}${e.value}`).join(', ')
        : "Нет эффекта";
    
    const data = {
        name,
        description: description || "Нет описания",
        effect: effectText
    };
    
    if (type === 'item') {
        data.quantity = parseInt(document.getElementById('itemQuantity').value) || 1;
        data.isConsumable = true;
    } else if (type === 'ability') {
        data.cooldownTotal = parseInt(document.getElementById('abilityCooldown').value) || 0;
    }
    
    try {
        let endpoint = '';
        switch (type) {
            case 'item':
                endpoint = `/api/player/${playerId}/inventory`;
                break;
            case 'ability':
                endpoint = `/api/player/${playerId}/abilities`;
                break;
            case 'passive':
                endpoint = `/api/player/${playerId}/passives`;
                break;
        }
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('Успешно добавлено!');
            closeAddItemModal();
            // Очищаем список эффектов
            document.getElementById('effectsList').innerHTML = '';
            // Обновляем модальное окно игрока
            if (selectedPlayerId) {
                const player = allPlayers.find(p => p.id === selectedPlayerId);
                if (player) {
                    updatePlayerModal(player);
                }
            }
        } else {
            alert('Ошибка добавления: ' + (result.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка добавления:', error);
        alert('Ошибка добавления: ' + error.message);
    }
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====
function setLogFilter(filter) {
    currentFilter = filter;
    
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-filter') === filter);
    });
    
    updateLogsList(allLogs);
}

async function clearLogs() {
    if (!confirm('Очистить весь журнал событий?')) return;
    
    try {
        const response = await fetch('/api/logs/clear', {
            method: 'DELETE'
        });
        
        if (!response.ok) {
            alert('Ошибка очистки логов');
        }
    } catch (error) {
        console.error('Ошибка очистки логов:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Обновленная функция завершения хода
async function endTurn() {
    try {
        const response = await fetch('/api/turn/end', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Ход завершен');
        } else {
            alert('Ошибка завершения хода: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка завершения хода:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Обновленная функция завершения дня
async function endDay() {
    try {
        const response = await fetch('/api/day/end', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('День завершен');
        } else {
            alert('Ошибка завершения дня: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка завершения дня:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Добавляем недостающие API маршруты для сервера
async function updatePlayerOnServer(playerId, updates) {
    try {
        const response = await fetch(`/api/player/${playerId}/update`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updates)
        });
        return await response.json();
    } catch (error) {
        console.error('Ошибка обновления игрока:', error);
        return { success: false };
    }
}

// ===== УПРАВЛЕНИЕ ИМЕНЕМ =====
async function savePlayerName() {
    if (!selectedPlayerId) return;
    
    const nameInput = document.getElementById('modalPlayerNameInput');
    const newName = nameInput.value.trim();
    
    if (!newName) {
        alert('Имя не может быть пустым');
        return;
    }
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/name`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newName })
        });
        
        const data = await response.json();
        if (data.success) {
            document.getElementById('modalPlayerName').textContent = newName;
            showNotification('Имя успешно изменено');
        } else {
            alert(data.error || 'Ошибка изменения имени');
        }
    } catch (error) {
        console.error('Ошибка изменения имени:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== УПРАВЛЕНИЕ ПОЛОМ =====
async function savePlayerGender() {
    if (!selectedPlayerId) return;
    
    const genderMale = document.getElementById('genderMale');
    const genderFemale = document.getElementById('genderFemale');
    const gender = genderMale.checked ? 'male' : 'female';
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/gender`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gender })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Пол успешно изменен');
        } else {
            alert(data.error || 'Ошибка изменения пола');
        }
    } catch (error) {
        console.error('Ошибка изменения пола:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== УПРАВЛЕНИЕ ЦВЕТОМ АВАТАРКИ =====
async function saveAvatarColor() {
    if (!selectedPlayerId) return;
    
    const colorPicker = document.getElementById('avatarColorPicker');
    const color = colorPicker.value;
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/avatar-color`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ color })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Цвет аватарки изменен');
        } else {
            alert(data.error || 'Ошибка изменения цвета');
        }
    } catch (error) {
        console.error('Ошибка изменения цвета:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Быстрое изменение HP
async function quickChangeHP(amount) {
    if (!selectedPlayerId || !amount) return;
    
    // Проверяем, существует ли игрок в текущем списке
    const player = allPlayers.find(p => p.id === selectedPlayerId);
    if (!player) {
        alert('Игрок не найден. Возможно, он был удален.');
        closeAllModals();
        return;
    }
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/hp/quick`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount })
        });
        
        const data = await response.json();
        console.log('Quick HP change response:', data);
        
        if (data.success) {
            // Обновляем значение в input
            const hpInput = document.getElementById('modalPlayerHP');
            if (hpInput) {
                hpInput.value = data.hp;
            }
            
            showNotification(`HP изменено на ${amount > 0 ? '+' : ''}${amount}`);
        } else {
            alert('Ошибка изменения HP: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка изменения HP:', error);
        alert('Ошибка соединения с сервером');
    }
}

// ===== ИЗМЕНЕНИЕ БРОНИ =====
async function changeArmor(amount) {
    if (!selectedPlayerId) return;
    
    const armorInput = document.getElementById('modalPlayerArmor');
    let currentArmor = parseInt(armorInput.value) || 0;
    currentArmor = Math.max(0, currentArmor + amount);
    armorInput.value = currentArmor;
    
    // Сохраняем изменения
    //await savePlayerChanges();
}

// ===== УПРАВЛЕНИЕ ХАРАКТЕРИСТИКАМИ =====
function setupStatButtons() {
    document.querySelectorAll('.stat-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const stat = e.target.getAttribute('data-stat');
            const isPlus = e.target.classList.contains('plus');
            const input = document.getElementById(`modalStat${stat.charAt(0).toUpperCase() + stat.slice(1)}`);
            let value = parseInt(input.value) || 10;
            
            value = isPlus ? Math.min(30, value + 1) : Math.max(1, value - 1);
            input.value = value;
        });
    });
}

// ===== МАССОВОЕ РЕДАКТИРОВАНИЕ ХАРАКТЕРИСТИК =====
async function setAllStats() {
    if (!selectedPlayerId) return;
    
    const value = parseInt(document.getElementById('bulkStatValue').value) || 10;
    
    if (value < 1 || value > 30) {
        alert('Значение должно быть от 1 до 30');
        return;
    }
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/stats/bulk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                str: value,
                dex: value,
                con: value,
                int: value,
                wis: value,
                cha: value
            })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Все характеристики установлены на ${value}`);
            document.querySelectorAll('.stat-input').forEach(input => {
                input.value = value;
            });
        } else {
            alert('Ошибка установки характеристик');
        }
    } catch (error) {
        console.error('Ошибка установки характеристик:', error);
        alert('Ошибка соединения с сервером');
    }
}

function randomizeStats() {
    document.querySelectorAll('.stat-input').forEach(input => {
        const randomValue = Math.floor(Math.random() * 8) + 8;
        input.value = randomValue;
    });
}

// Функция для обновления модального окна игрока
function updatePlayerModal(player) {
    // Основная информация
    document.getElementById('modalPlayerName').textContent = player.name;
    document.getElementById('modalPlayerNameInput').value = player.name;
    document.getElementById('modalPlayerId').textContent = player.id;
    
    // Пол
    document.getElementById('genderMale').checked = player.gender === 'male';
    document.getElementById('genderFemale').checked = player.gender === 'female';

    // История
    document.getElementById('modalPlayerHistory').value = player.history || '';
    
    // Цвет аватарки
    const colorPicker = document.getElementById('avatarColorPicker');
    if (player.avatarColor) {
        colorPicker.value = player.avatarColor;
    } else {
        colorPicker.value = player.gender === 'male' ? '#4cc9f0' : '#f72585';
    }
    
    // Статус
    document.getElementById('modalPlayerStatus').textContent = player.sessionId ? 'Онлайн' : 'Не в сети';
    document.getElementById('modalPlayerStatus').className = player.sessionId ? 'status-online' : 'status-offline';
    
    // Время создания
    if (player.createdAt) {
        const date = new Date(player.createdAt);
        document.getElementById('modalPlayerCreated').textContent = 
            date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
    }
    
    // HP и броня
    document.getElementById('modalPlayerHP').value = player.hp;
    document.getElementById('modalPlayerMaxHP').value = player.maxHp;
    document.getElementById('modalPlayerArmor').value = player.armor;
    
    // Характеристики с эффектами
    const totalStats = calculateTotalStats(player);
    if (player.stats) {
        document.getElementById('modalStatStr').value = totalStats.str;
        document.getElementById('modalStatDex').value = totalStats.dex;
        document.getElementById('modalStatCon').value = totalStats.con;
        document.getElementById('modalStatInt').value = totalStats.int;
        document.getElementById('modalStatWis').value = totalStats.wis;
        document.getElementById('modalStatCha').value = totalStats.cha;
    }
    
    // Обновляем списки
    updateModalInventoryList(player.inventory || []);
    updateModalAbilitiesList(player.abilities || []);
    updateModalPassivesList(player.passives || []);
}

// Функция для обновления списка врагов в модальном окне
function updateModalEnemiesList(enemies) {
    const container = document.getElementById('modalEnemiesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    enemies.forEach(enemy => {
        const hpPercent = (enemy.hp / enemy.maxHp) * 100;
        
        const enemyElement = document.createElement('div');
        enemyElement.className = 'enemy-card';
        enemyElement.innerHTML = `
            <div class="enemy-header">
                <h4>${enemy.name}</h4>
                <span class="enemy-difficulty ${enemy.difficulty}">
                    ${getDifficultyLabel(enemy.difficulty)}
                </span>
            </div>
            <div class="enemy-stats">
                <div class="hp-bar" style="height: 8px; margin-bottom: 5px;">
                    <div class="hp-fill" style="width: ${hpPercent}%; background-color: #f44336;"></div>
                </div>
                <div class="enemy-stat">HP: ${enemy.hp}/${enemy.maxHp}</div>
                <div class="enemy-stat">Броня: ${enemy.armor}</div>
            </div>
            <div class="enemy-controls">
                <button class="small-btn" onclick="editEnemy('${enemy.id}')">✏️</button>
                <button class="small-btn delete" onclick="deleteEnemyFromModal('${enemy.id}')">🗑️</button>
            </div>
        `;
        
        container.appendChild(enemyElement);
    });
    
    if (enemies.length === 0) {
        container.innerHTML = '<div class="empty-state">Врагов нет. Создайте первого врага!</div>';
    }
}

// Функция для удаления врага из модального окна
async function deleteEnemyFromModal(enemyId) {
    if (!confirm('Вы уверены, что хотите удалить этого врага?')) return;
    
    try {
        const response = await fetch(`/api/enemy/${enemyId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Враг удален');
            socket.emit('getData');
        } else {
            alert('Ошибка удаления врага');
        }
    } catch (error) {
        console.error('Ошибка удаления врага:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция для редактирования врага
async function editEnemy(enemyId) {
    try {
        // Загружаем данные врага
        const response = await fetch(`/api/enemy/${enemyId}`);
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.success || !data.enemy) {
            alert('Не удалось загрузить данные врага');
            return;
        }
        
        const enemy = data.enemy;
        
        // Создаем модальное окно для редактирования
        const modalHtml = `
            <div id="editEnemyModal" class="modal active">
                <div class="modal-content" style="max-width: 600px;">
                    <div class="modal-header">
                        <h2>Редактировать врага: ${enemy.name}</h2>
                        <button class="close-modal" onclick="document.getElementById('editEnemyModal').remove()">&times;</button>
                    </div>
                    <div class="modal-body">
                        <form id="editEnemyForm" class="modal-form">
                            <div class="form-group">
                                <label for="editEnemyName">Имя врага:</label>
                                <input type="text" id="editEnemyName" value="${enemy.name}" required>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label for="editEnemyHP">Текущее HP:</label>
                                    <input type="number" id="editEnemyHP" value="${enemy.hp}" min="0" required>
                                </div>
                                <div class="form-group">
                                    <label for="editEnemyMaxHP">Макс. HP:</label>
                                    <input type="number" id="editEnemyMaxHP" value="${enemy.maxHp}" min="1" required>
                                </div>
                            </div>
                            <div class="form-group">
                                <label for="editEnemyArmor">Броня:</label>
                                <input type="number" id="editEnemyArmor" value="${enemy.armor}" min="0" required>
                            </div>
                            <h3>Характеристики</h3>
                            <div class="stats-grid">
                                <div class="stat-control">
                                    <label>STR</label>
                                    <input type="number" id="editEnemyStr" value="${enemy.stats?.str || 10}" min="1" max="30">
                                </div>
                                <div class="stat-control">
                                    <label>DEX</label>
                                    <input type="number" id="editEnemyDex" value="${enemy.stats?.dex || 10}" min="1" max="30">
                                </div>
                                <div class="stat-control">
                                    <label>CON</label>
                                    <input type="number" id="editEnemyCon" value="${enemy.stats?.con || 10}" min="1" max="30">
                                </div>
                                <div class="stat-control">
                                    <label>INT</label>
                                    <input type="number" id="editEnemyInt" value="${enemy.stats?.int || 10}" min="1" max="30">
                                </div>
                                <div class="stat-control">
                                    <label>WIS</label>
                                    <input type="number" id="editEnemyWis" value="${enemy.stats?.wis || 10}" min="1" max="30">
                                </div>
                                <div class="stat-control">
                                    <label>CHA</label>
                                    <input type="number" id="editEnemyCha" value="${enemy.stats?.cha || 10}" min="1" max="30">
                                </div>
                            </div>
                            <div class="form-group">
                                <label for="editEnemyDescription">Описание:</label>
                                <textarea id="editEnemyDescription" rows="3">${enemy.description || ''}</textarea>
                            </div>
                        </form>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="save-btn" onclick="saveEnemyChanges('${enemyId}')">💾 Сохранить</button>
                        <button type="button" class="cancel-btn" onclick="document.getElementById('editEnemyModal').remove()">Отмена</button>
                    </div>
                </div>
            </div>
        `;
        
        // Добавляем модальное окно в DOM
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        
    } catch (error) {
        console.error('Ошибка редактирования врага:', error);
        alert('Ошибка загрузки данных врага: ' + error.message);
    }
}

// Функция сохранения изменений врага
async function saveEnemyChanges(enemyId) {
    const name = document.getElementById('editEnemyName').value.trim();
    const hp = parseInt(document.getElementById('editEnemyHP').value);
    const maxHp = parseInt(document.getElementById('editEnemyMaxHP').value);
    const armor = parseInt(document.getElementById('editEnemyArmor').value);
    const description = document.getElementById('editEnemyDescription').value.trim();
    
    const stats = {
        str: parseInt(document.getElementById('editEnemyStr').value) || 10,
        dex: parseInt(document.getElementById('editEnemyDex').value) || 10,
        con: parseInt(document.getElementById('editEnemyCon').value) || 10,
        int: parseInt(document.getElementById('editEnemyInt').value) || 10,
        wis: parseInt(document.getElementById('editEnemyWis').value) || 10,
        cha: parseInt(document.getElementById('editEnemyCha').value) || 10
    };
    
    if (!name) {
        alert('Введите имя врага');
        return;
    }
    
    if (hp < 0 || maxHp <= 0) {
        alert('Некорректные значения HP');
        return;
    }
    
    if (hp > maxHp) {
        alert('Текущее HP не может быть больше максимального');
        return;
    }
    
    try {
        const response = await fetch(`/api/enemy/${enemyId}/update`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                name,
                hp,
                maxHp,
                armor,
                stats,
                description
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Данные врага "${name}" обновлены`);
            document.getElementById('editEnemyModal').remove();
        } else {
            alert('Ошибка обновления: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка обновления врага:', error);
        alert('Ошибка обновления врага: ' + error.message);
    }
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====
function copyPlayerId() {
    const playerId = document.getElementById('modalPlayerId').textContent;
    navigator.clipboard.writeText(playerId).then(() => {
        showNotification('ID скопирован в буфер обмена');
    }).catch(err => {
        console.error('Ошибка копирования:', err);
    });
}

function showNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: #4CAF50;
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        z-index: 10000;
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 300);
    }, 3000);
}


// Добавляем анимации для уведомлений
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);

// Функция выхода
window.logout = function() {
    localStorage.removeItem('isAdmin');
    window.location.href = '/';
};

// Защитная привязка кнопки добавления игрока (если по какой-то причине обработчик не навешан)
document.addEventListener('DOMContentLoaded', () => {
    const addPlayerBtn = document.getElementById('addPlayerBtn');
    if (addPlayerBtn && !addPlayerBtn.dataset.bound) {
        // addNewPlayer у вас уже реализована — используем её
        addPlayerBtn.addEventListener('click', (e) => {
            e.preventDefault();
            addNewPlayer();
        });
        addPlayerBtn.dataset.bound = '1';
    } else if (!addPlayerBtn) {
        console.warn('Кнопка addPlayerBtn не найдена в DOM (admin.js)');
    }
});


function updateLogsUI(logs) {
    const container = document.getElementById('logsContainer');
    container.innerHTML = '';

    logs.forEach(log => {
        const div = document.createElement('div');
        div.className = `log-item ${log.type}`;
        div.textContent = `[${new Date(log.timestamp).toLocaleTimeString()}] ${log.message}`;
        container.appendChild(div);
    });

    // 👇 ВАЖНО
    container.scrollTop = container.scrollHeight;
}

// Сохранение истории
async function savePlayerHistory() {
    if (!selectedPlayerId) return;
    
    const historyText = document.getElementById('modalPlayerHistory').value;
    
    try {
        const response = await fetch(`/api/player/${selectedPlayerId}/history`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ history: historyText })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('История сохранена');
            
            // Обновляем текущего игрока в списке
            const playerIndex = allPlayers.findIndex(p => p.id === selectedPlayerId);
            if (playerIndex !== -1) {
                allPlayers[playerIndex].history = historyText;
            }
        } else {
            alert('Ошибка сохранения истории: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка сохранения истории:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция форматирования текста истории
function formatHistoryText() {
    const textarea = document.getElementById('modalPlayerHistory');
    if (!textarea) return;
    
    const text = textarea.value;
    
    // Пример простого форматирования
    const formatted = text
        .replace(/\n\s*\n/g, '\n\n') // Убираем лишние пробелы
        .replace(/([.!?])\s+/g, '$1\n\n'); // Добавляем абзацы после точек
    
    textarea.value = formatted;
    showNotification('Текст отформатирован');
}

// Загрузка сохранённых профилей
async function loadSavedProfiles() {
    try {
        const response = await fetch('/api/admin/profiles');
        const profiles = await response.json();
        
        if (!response.ok) {
            throw new Error(profiles.error || 'Ошибка загрузки профилей');
        }
        
        const container = document.getElementById('profilesList');
        if (!container) return;
        
        container.innerHTML = '';
        
        if (profiles.length === 0) {
            container.innerHTML = '<div class="empty-state">Нет сохранённых профилей</div>';
            return;
        }
        
        profiles.forEach(profile => {
            const profileCard = document.createElement('div');
            profileCard.className = 'profile-card';
            profileCard.innerHTML = `
                <div class="profile-header">
                    <div class="profile-avatar" style="background-color: ${profile.gender === 'male' ? '#4cc9f0' : '#f72585'}">
                        ${profile.name.charAt(0).toUpperCase()}
                    </div>
                    <div class="profile-info">
                        <h4>${profile.name}</h4>
                        <div class="profile-meta">
                            <span>${profile.gender === 'male' ? '♂' : '♀'}</span>
                            <span>ID: ${profile.id.substring(0, 8)}</span>
                            <span class="profile-saved-by">${profile.savedBy === 'admin' ? '👑 Админ' : '👤 Игрок'}</span>
                        </div>
                    </div>
                </div>
                <div class="profile-details">
                    <div class="profile-date">
                        📅 ${new Date(profile.savedAt).toLocaleDateString()}
                    </div>
                    <div class="profile-controls">
                        <button class="small-btn restore-btn" onclick="restoreProfile('${profile.id}')">
                            🔄 Восстановить
                        </button>
                        <button class="small-btn delete-btn" onclick="deleteProfile('${profile.id}')">
                            🗑️ Удалить
                        </button>
                    </div>
                </div>
            `;
            
            container.appendChild(profileCard);
        });
    } catch (error) {
        console.error('Ошибка загрузки профилей:', error);
        container.innerHTML = `<div class="error-state">${error.message}</div>`;
    }
}

// Восстановление профиля
async function restoreProfile(profileId) {
    if (!profileId) {
        alert('Не указан ID профиля');
        return;
    }
    
    if (!confirm(`Восстановить профиль?`)) return;
    
    try {
        const response = await fetch('/api/admin/profile/restore', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ profileId })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Профиль восстановлен: ${data.player.name}`);
            socket.emit('getData');
            loadSavedProfiles();
        } else {
            alert('Ошибка восстановления: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка восстановления профиля:', error);
        alert('Ошибка восстановления: ' + error.message);
    }
}

// Удаление профиля
async function deleteProfile(profileId) {
    if (!confirm('Вы уверены, что хотите удалить этот сохранённый профиль?')) return;
    
    try {
        const response = await fetch(`/api/admin/profile/${profileId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Профиль удалён');
            loadSavedProfiles();
        } else {
            alert('Ошибка удаления: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка удаления профиля:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Сохранение профиля текущего игрока
async function saveCurrentProfile() {
    if (!selectedPlayerId) {
        alert('Не выбран игрок для сохранения');
        return;
    }
    
    try {
        const response = await fetch(`/api/admin/player/${selectedPlayerId}/save`, {
            method: 'POST'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Профиль игрока сохранён`);
            loadSavedProfiles();
        } else {
            alert('Ошибка сохранения: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка сохранения профиля:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Сохранение всех игроков
async function backupAllPlayers() {
    if (!confirm('Сохранить профили всех игроков?')) return;
    
    try {
        const response = await fetch('/api/admin/players/backup', {
            method: 'POST'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Сохранено: ${data.savedCount} профилей`);
            loadSavedProfiles();
        } else {
            alert('Ошибка массового сохранения');
        }
    } catch (error) {
        console.error('Ошибка массового сохранения:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция принудительного отключения игрока
async function disconnectPlayer(playerId) {
    if (!confirm('Принудительно отключить игрока? Он сможет переподключиться.')) return;
    
    try {
        const response = await fetch(`/api/player/${playerId}/disconnect`, {
            method: 'POST'
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('Игрок отключен');
        } else {
            alert('Ошибка отключения: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка отключения:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Функция загрузки начальных данных
async function loadInitialData() {
    try {
        // Загружаем игроков
        const playersResponse = await fetch('/api/players');
        const players = await playersResponse.json();
        handlePlayersUpdate(players);
        
        // Загружаем врагов
        const enemiesResponse = await fetch('/api/enemies');
        const enemies = await enemiesResponse.json();
        handleEnemiesUpdate(enemies);
        
        // Загружаем логи
        const logsResponse = await fetch('/api/logs');
        const logs = await logsResponse.json();
        handleLogsUpdate(logs);
        
    } catch (error) {
        console.error('Ошибка загрузки данных:', error);
        showNotification('Ошибка загрузки данных', 'error');
    }
}

// Функция для обновления характеристик врага при выборе сложности
function updateEnemyAdvancedStats() {
    const difficulty = document.getElementById('enemyAdvancedDifficulty').value;
    
    // Базовые значения для разных сложностей
    const difficulties = {
        easy: { hp: 30, maxHp: 30, armor: 5, str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
        medium: { hp: 50, maxHp: 50, armor: 10, str: 12, dex: 12, con: 12, int: 12, wis: 12, cha: 12 },
        hard: { hp: 100, maxHp: 100, armor: 15, str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16 },
        boss: { hp: 200, maxHp: 200, armor: 20, str: 20, dex: 20, con: 20, int: 20, wis: 20, cha: 20 }
    };
    
    if (difficulty !== 'custom' && difficulties[difficulty]) {
        const stats = difficulties[difficulty];
        document.getElementById('enemyAdvancedHP').value = stats.hp;
        document.getElementById('enemyAdvancedMaxHP').value = stats.maxHp;
        document.getElementById('enemyAdvancedArmor').value = stats.armor;
        document.getElementById('enemyAdvancedStr').value = stats.str;
        document.getElementById('enemyAdvancedDex').value = stats.dex;
        document.getElementById('enemyAdvancedCon').value = stats.con;
        document.getElementById('enemyAdvancedInt').value = stats.int;
        document.getElementById('enemyAdvancedWis').value = stats.wis;
        document.getElementById('enemyAdvancedCha').value = stats.cha;
    }
}

// Функция для открытия модального окна расширенного создания врага
function openCreateEnemyAdvancedModal() {
    document.getElementById('createEnemyAdvancedModal').classList.add('active');
    // Сбросить значения к стандартным
    updateEnemyAdvancedStats();
}

// Функция для создания врага с расширенными параметрами
async function createEnemyAdvanced() {
    const name = document.getElementById('enemyAdvancedName').value.trim();
    const difficulty = document.getElementById('enemyAdvancedDifficulty').value;
    const hp = parseInt(document.getElementById('enemyAdvancedHP').value);
    const maxHp = parseInt(document.getElementById('enemyAdvancedMaxHP').value);
    const armor = parseInt(document.getElementById('enemyAdvancedArmor').value);
    const description = document.getElementById('enemyAdvancedDescription').value.trim();
    
    const stats = {
        str: parseInt(document.getElementById('enemyAdvancedStr').value) || 10,
        dex: parseInt(document.getElementById('enemyAdvancedDex').value) || 10,
        con: parseInt(document.getElementById('enemyAdvancedCon').value) || 10,
        int: parseInt(document.getElementById('enemyAdvancedInt').value) || 10,
        wis: parseInt(document.getElementById('enemyAdvancedWis').value) || 10,
        cha: parseInt(document.getElementById('enemyAdvancedCha').value) || 10
    };
    
    if (!name) {
        alert('Введите имя врага');
        return;
    }
    
    if (hp <= 0 || maxHp <= 0) {
        alert('HP должно быть положительным числом');
        return;
    }
    
    if (hp > maxHp) {
        alert('Текущее HP не может быть больше максимального');
        return;
    }
    
    try {
        const response = await fetch('/api/enemy/create/advanced', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ 
                name, 
                difficulty,
                hp,
                maxHp,
                armor,
                stats,
                description
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Враг "${name}" создан`);
            document.getElementById('createEnemyAdvancedModal').classList.remove('active');
            document.getElementById('createEnemyAdvancedForm').reset();
            // Обновляем список врагов
            socket.emit('getData');
        } else {
            alert('Ошибка создания врага: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка создания врага:', error);
        alert('Ошибка создания врага: ' + error.message);
    }
}

// Функция для нанесения урона врагу
async function applyDamageToEnemy(enemyId) {
    const damage = prompt('Введите количество урона для нанесения:', '10');
    
    if (!damage || isNaN(damage) || parseInt(damage) <= 0) {
        alert('Введите корректное значение урона');
        return;
    }

    const damageValue = parseInt(damage);
    
    try {
        const response = await fetch(`/api/enemy/${enemyId}/damage`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ damage: damageValue }) // Убедитесь, что это объект
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        const data = await response.json();
        if (data.success) {
            showNotification(`Нанесено ${damage} урона врагу`);
        } else {
            alert('Ошибка нанесения урона: ' + (data.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка нанесения урона:', error);
        alert('Ошибка нанесения урона: ' + error.message);
    }
}

// Обновление списка профилей
document.getElementById('refreshProfilesBtn')?.addEventListener('click', loadSavedProfiles);
document.getElementById('backupAllBtn')?.addEventListener('click', backupAllPlayers);
document.getElementById('saveProfileBtn')?.addEventListener('click', saveCurrentProfile);

// Инициализация при загрузке страницы
window.addEventListener('DOMContentLoaded', async () => {
    setupEventListeners();
    setupModals();
    
    // Запрашиваем начальные данные
    await loadInitialData();
    
    // Слушаем обновления от сервера
    socket.on('playersUpdate', handlePlayersUpdate);
    socket.on('logsUpdate', handleLogsUpdate);
    socket.on('enemiesUpdate', handleEnemiesUpdate);
    
    // Загружаем профили
    loadSavedProfiles();
});