const socket = io();

// Глобальные переменные
let currentPlayer = null;
let updateCooldown = false;

// Проверка авторизации игрока
window.addEventListener('DOMContentLoaded', async () => {
    const playerId = localStorage.getItem('playerId');
    
    if (!playerId) {
        // Если нет ID игрока, возвращаем на страницу входа
        window.location.href = '/';
        return;
    }
    
    // Загружаем данные игрока
    await loadPlayerData(playerId);
    
    // Настраиваем интерфейс
    setupUI();
    setupTabs();
    
    // Устанавливаем WebSocket соединение
    socket.emit('pageInfo', 'game');
    socket.emit('playerAuth', playerId);
    
    // Слушаем обновления от сервера с задержкой
    socket.on('playersUpdate', async (players) => {
        if (!updateCooldown) {
            updateCooldown = true;
            const player = players.find(p => p.id === playerId);
            if (player) {
                await updatePlayerUI(player);
            }
            setTimeout(() => { updateCooldown = false; }, 500);
        }
    });
});

// Загрузка данных игрока
async function loadPlayerData(playerId) {
    try {
        const response = await fetch(`/api/player/${playerId}/full`);
        const data = await response.json();
        
        if (data.success) {
            currentPlayer = data.player;
            
            // Сохраняем имя для будущих входов
            localStorage.setItem('playerName', currentPlayer.name);
            localStorage.setItem('playerGender', currentPlayer.gender);
            
            // Обновляем UI
            updateStatsUI();
            updateInventoryUI();
            updateAbilitiesUI();
            updatePassivesUI();
            updateEffectsUI();
            updateHistoryUI();
        } else {
            // Если игрок не найден, выходим
            localStorage.removeItem('playerId');
            window.location.href = '/';
        }
    } catch (error) {
        console.error('Ошибка загрузки данных:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Настройка интерфейса
function setupUI() {
    if (!currentPlayer) return;
    
    // Основная информация
    document.getElementById('playerName').textContent = currentPlayer.name;
    
    // Устанавливаем цвет аватарки
    const avatar = document.getElementById('playerAvatar');
    const avatarColor = currentPlayer.avatarColor || 
                       (currentPlayer.gender === 'male' ? '#4cc9f0' : '#f72585');
    
    avatar.style.backgroundColor = avatarColor;
    avatar.textContent = currentPlayer.name.charAt(0).toUpperCase();
    
    // Пол и ID
    document.getElementById('playerGender').textContent = currentPlayer.gender === 'male' ? '♂' : '♀';
    const playerId = localStorage.getItem('playerId');
    if (playerId) {
        document.getElementById('playerIdShort').textContent = playerId.substring(0, 8);
    }
    
    // Характеристики
    updateStatsUI(); // Это вызовет updateHPBar()
}

// Обновление полоски HP
function updateHPBar() {
    if (!currentPlayer) return;
    
    const hpPercent = (currentPlayer.hp / currentPlayer.maxHp) * 100;
    const hpFill = document.getElementById('hpFill');
    
    if (hpFill) {
        // Устанавливаем ширину
        hpFill.style.width = `${Math.max(0, Math.min(100, hpPercent))}%`;
        
        // Удаляем старые классы
        hpFill.classList.remove('high', 'medium', 'low');
        
        // Добавляем класс в зависимости от процента HP
        if (hpPercent > 60) {
            hpFill.classList.add('high');
        } else if (hpPercent > 30) {
            hpFill.classList.add('medium');
        } else {
            hpFill.classList.add('low');
        }
    }
}

// Обновление характеристик
function updateStatsUI() {
    if (!currentPlayer) return;
    
    // Вычисляем суммарные характеристики с эффектами
    const totalStats = calculateTotalStats(currentPlayer);
    
    // Обновляем основную информацию в шапке
    document.getElementById('currentHP').textContent = currentPlayer.hp;
    document.getElementById('maxHP').textContent = currentPlayer.maxHp;
    document.getElementById('armorValue').textContent = totalStats.armor;
    
    // Обновляем карточки основных показателей
    const mainStatsContainer = document.querySelector('.main-stats');
    if (mainStatsContainer) {
        mainStatsContainer.innerHTML = `
            <div class="stat-card">
                <div class="stat-value">${currentPlayer.hp}</div>
                <div class="stat-label">Текущее HP</div>
            </div>
            <div class="stat-card">
                <div class="stat-value">${currentPlayer.maxHp}</div>
                <div class="stat-label">Макс. HP</div>
            </div>
            <div class="stat-card">
                <div class="stat-value">${totalStats.armor}</div>
                <div class="stat-label">Броня</div>
            </div>
        `;
    }
    
    // Обновляем основные характеристики с эффектами
    if (currentPlayer.stats) {
        document.getElementById('stat-str').textContent = formatStatWithEffects(totalStats.str, currentPlayer.stats.str);
        document.getElementById('stat-dex').textContent = formatStatWithEffects(totalStats.dex, currentPlayer.stats.dex);
        document.getElementById('stat-con').textContent = formatStatWithEffects(totalStats.con, currentPlayer.stats.con);
        document.getElementById('stat-int').textContent = formatStatWithEffects(totalStats.int, currentPlayer.stats.int);
        document.getElementById('stat-wis').textContent = formatStatWithEffects(totalStats.wis, currentPlayer.stats.wis);
        document.getElementById('stat-cha').textContent = formatStatWithEffects(totalStats.cha, currentPlayer.stats.cha);
    }
    
    // Обновляем полоску HP
    updateHPBar();
}

// Добавляем вспомогательные функции
function calculateTotalStats(player) {
    const baseStats = player.stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    const totalStats = { ...baseStats, armor: player.armor || 10 };

    // 1) Применяем эффекты (временные)
    if (player.effects && Array.isArray(player.effects)) {
        player.effects.forEach(effect => {
            if (!effect || !effect.target) return;
            const val = Number(effect.value) || 0;
            if (effect.target === 'armor') {
                totalStats.armor += val;
            } else if (effect.target in totalStats) {
                totalStats[effect.target] += val;
            }
        });
    }

    // 2) Применяем пассивки: поддерживаем объектный формат и строковый формат
    if (player.passives && Array.isArray(player.passives)) {
        player.passives.forEach(passive => {
            if (!passive || !passive.effect) return;

            // 2.1 Если эффект уже объектом { target, value }
            if (typeof passive.effect === 'object' && passive.effect !== null) {
                const { target, value } = passive.effect;
                if (!target || typeof value !== 'number') return;
                if (target === 'armor') {
                    totalStats.armor += value;
                } else if (target in totalStats) {
                    totalStats[target] += value;
                }
                return;
            }

            // 2.2 Если эффект — строка, парсим
            if (typeof passive.effect === 'string') {
                const effectStr = passive.effect;
                // Найдём числовое значение (первое встречное)
                const valueMatch = effectStr.match(/([+-]?\d+)/);
                if (!valueMatch) return;
                const val = parseInt(valueMatch[1], 10);

                // Карта возможных целевых ключей (англ/рус/сокращения)
                const targets = {
                    armor: /(^|\b)(armor|брон|броня|Броня)(\b|$)/i,
                    str:   /(^|\b)(str|сила|str\b)(\b|$)/i,
                    dex:   /(^|\b)(dex|ловк|ловкость|dex\b)(\b|$)/i,
                    con:   /(^|\b)(con|кон|телосл|телосложение)(\b|$)/i,
                    int:   /(^|\b)(int|интеллект|int\b)(\b|$)/i,
                    wis:   /(^|\b)(wis|мудрость|мудр)(\b|$)/i,
                    cha:   /(^|\b)(cha|харизма|хар)(\b|$)/i
                };

                for (const key in targets) {
                    if (targets[key].test(effectStr)) {
                        if (key === 'armor') {
                            totalStats.armor += val;
                        } else if (key in totalStats) {
                            totalStats[key] += val;
                        }
                        break;
                    }
                }
            }
        });
    }

    return totalStats;
}


function formatStatWithEffects(totalStat, baseStat) {
    const diff = totalStat - baseStat;
    if (diff === 0) {
        return totalStat;
    }
    const sign = diff > 0 ? '+' : '';
    return `${totalStat} (${sign}${diff})`;
}

// Настройка вкладок
function setupTabs() {
    document.querySelectorAll('.tab-btn').forEach(button => {
        button.addEventListener('click', () => {
            // Убираем активный класс у всех кнопок
            document.querySelectorAll('.tab-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            
            // Добавляем активный класс текущей кнопке
            button.classList.add('active');
            
            // Скрываем все вкладки
            document.querySelectorAll('.tab-pane').forEach(pane => {
                pane.classList.remove('active');
            });
            
            // Показываем нужную вкладку
            const tabId = button.getAttribute('data-tab');
            document.getElementById(tabId).classList.add('active');
        });
    });
}

// Обновление интерфейса инвентаря
function updateInventoryUI() {
    if (!currentPlayer || !currentPlayer.inventory) return;
    
    const container = document.getElementById('inventoryList');
    const totalItemsElement = document.getElementById('totalItems');
    
    if (!container) return;
    
    container.innerHTML = '';
    
    // Подсчет общего количества предметов
    let totalItemsCount = 0;
    
    currentPlayer.inventory.forEach(item => {
        const quantity = item.quantity || 1;
        totalItemsCount += quantity;
        
        const itemElement = document.createElement('div');
        itemElement.className = 'card inventory-item';
        itemElement.setAttribute('data-item-id', item.id);
        itemElement.innerHTML = `
            <h3>${item.name}</h3>
            <p>${item.description}</p>
            <div class="card-footer">
                <div class="quantity-display">Кол-во: ${quantity}</div>
                <button class="use-btn use-item-btn" ${item.isConsumable ? '' : 'disabled'}>
                    ${item.isConsumable ? 'Использовать' : 'Не расходуется'}
                </button>
            </div>
        `;
        
        if (item.isConsumable) {
            itemElement.querySelector('.use-item-btn').addEventListener('click', () => {
                useItem(item.id);
            });
        }
        
        container.appendChild(itemElement);
    });
    
    // Обновляем счетчик предметов
    if (totalItemsElement) {
        totalItemsElement.textContent = totalItemsCount;
    }
    
    // Если инвентарь пуст
    if (currentPlayer.inventory.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <h3>Инвентарь пуст</h3>
                <p>Попросите Мастера добавить вам предметы</p>
            </div>
        `;
    }
}

// Обновление интерфейса способностей
function updateAbilitiesUI() {
    if (!currentPlayer || !currentPlayer.abilities) return;
    
    const container = document.getElementById('abilitiesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    currentPlayer.abilities.forEach(ability => {
        const cooldownPercent = ability.cooldownTotal > 0 
            ? (ability.cooldownCurrent / ability.cooldownTotal) * 100 
            : 0;
        
        const abilityElement = document.createElement('div');
        abilityElement.className = 'card ability-item';
        abilityElement.setAttribute('data-ability-id', ability.id);
        abilityElement.innerHTML = `
            <h3>${ability.name}</h3>
            <p>${ability.description}</p>
            <div class="ability-status">
                <div class="cooldown-display ${ability.cooldownCurrent === 0 ? 'active' : ''}">
                    КД: ${ability.cooldownCurrent}/${ability.cooldownTotal}
                </div>
                <div class="cooldown-bar">
                    <div class="cooldown-progress" style="width: ${cooldownPercent}%"></div>
                </div>
            </div>
            <div class="card-footer">
                <div class="effect-info">Эффект: ${ability.effect || 'Нет описания'}</div>
                <button class="use-btn use-ability-btn" ${ability.cooldownCurrent === 0 ? '' : 'disabled'}>
                    ${ability.cooldownCurrent === 0 ? 'Использовать' : 'На КД'}
                </button>
            </div>
        `;
        
        if (ability.cooldownCurrent === 0) {
            abilityElement.querySelector('.use-ability-btn').addEventListener('click', () => {
                useAbility(ability.id);
            });
        }
        
        container.appendChild(abilityElement);
    });
    
    // Если способностей нет
    if (currentPlayer.abilities.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <h3>Способностей нет</h3>
                <p>Попросите Мастера добавить вам способности</p>
            </div>
        `;
    }
}

// Обновление интерфейса эффектов
function updateEffectsUI() {
    if (!currentPlayer || !currentPlayer.effects) return;
    
    const container = document.getElementById('effectsList');
    const totalEffectsElement = document.getElementById('totalEffects');
    
    if (!container) return;
    
    container.innerHTML = '';
    
    // Фильтруем только активные эффекты (с duration > 0)
    const activeEffects = currentPlayer.effects.filter(effect => 
        effect.duration === 0 || effect.duration > 0
    );
    
    if (totalEffectsElement) {
        totalEffectsElement.textContent = activeEffects.length;
    }
    
    activeEffects.forEach(effect => {
        const effectElement = document.createElement('div');
        effectElement.className = 'card effect-item';
        effectElement.setAttribute('data-effect-id', effect.id || effect.source);
        effectElement.innerHTML = `
            <div class="effect-header">
                <h3>${effect.name || effect.source}</h3>
                <span class="effect-duration">
                    ${effect.duration === 0 ? 'Постоянный' : `${effect.duration} ходов`}
                </span>
            </div>
            <p class="effect-description">${effect.description || 'Без описания'}</p>
            <div class="effect-details">
                <div class="effect-target">
                    <strong>Цель:</strong> ${getEffectTargetLabel(effect.target)}
                </div>
                <div class="effect-value">
                    <strong>Значение:</strong> ${effect.value > 0 ? '+' : ''}${effect.value}
                </div>
            </div>
            <div class="card-footer">
                <small class="effect-time">
                    Применен: ${formatTime(effect.appliedAt || effect.createdAt)}
                </small>
            </div>
        `;
        
        container.appendChild(effectElement);
    });
    
    // Если эффектов нет
    if (activeEffects.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <h3>Нет активных эффектов</h3>
                <p>Активные эффекты будут отображаться здесь</p>
            </div>
        `;
    }
}

// Вспомогательные функции
function getEffectTargetLabel(target) {
    const labels = {
        'hp': 'Здоровье',
        'maxHp': 'Макс. здоровье',
        'armor': 'Броня',
        'str': 'Сила',
        'dex': 'Ловкость',
        'con': 'Телосложение',
        'int': 'Интеллект',
        'wis': 'Мудрость',
        'cha': 'Харизма'
    };
    return labels[target] || target;
}

function formatTime(timestamp) {
    if (!timestamp) return 'Неизвестно';
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Обновленная функция использования предмета
async function useItem(itemId) {
    if (!currentPlayer) return;
    
    const itemElement = document.querySelector(`[data-item-id="${itemId}"]`);
    if (itemElement) {
        itemElement.classList.add('used');
        setTimeout(() => itemElement.classList.remove('used'), 500);
    }
    
    try {
        const response = await fetch(`/api/player/${currentPlayer.id}/use-item`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itemId })
        });
        
        const data = await response.json();
        if (data.success) {
            currentPlayer = data.player;
            updateStatsUI();
            updateInventoryUI();
            showNotification('Предмет использован!', 'success');
            
            // Показываем эффект если есть
            const item = currentPlayer.inventory?.find(i => i.id === itemId) || 
                       data.player.inventory?.find(i => i.id === itemId);
            if (item && item.effect?.hp) {
                showNotification(`+${item.effect.hp} HP`, 'success');
            }
        } else {
            showNotification('Ошибка: ' + data.error, 'error');
        }
    } catch (error) {
        console.error('Ошибка использования предмета:', error);
        showNotification('Ошибка соединения с сервером', 'error');
    }
}

// Обновленная функция использования способности
async function useAbility(abilityId) {
    if (!currentPlayer) return;
    
    const abilityElement = document.querySelector(`[data-ability-id="${abilityId}"]`);
    if (abilityElement) {
        abilityElement.classList.add('used');
        setTimeout(() => abilityElement.classList.remove('used'), 500);
    }
    
    try {
        const response = await fetch(`/api/player/${currentPlayer.id}/use-ability`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ abilityId })
        });
        
        const data = await response.json();
        if (data.success) {
            currentPlayer = data.player;
            updateStatsUI();
            updateAbilitiesUI();
            
            if (data.ability) {
                const ability = data.ability;
                showNotification(`${ability.name} использована!`, 'success');
                
                if (ability.cooldownTotal > 0) {
                    showNotification(`Перезарядка: ${ability.cooldownTotal} ходов`, 'info');
                }
                
                // Показываем эффект если можно определить
                if (ability.name.includes("Лечение") || ability.effect?.includes("восстанавливает")) {
                    // Поиск числа в описании эффекта
                    const healMatch = ability.effect?.match(/\d+d\d+\+\d+|\d+/);
                    if (healMatch) {
                        showNotification(`Эффект: ${healMatch[0]}`, 'info');
                    }
                }
            }
        } else if (data.cooldown) {
            showNotification(`Способность на перезарядке. Осталось: ${data.cooldown} ходов`, 'error');
        } else {
            showNotification('Ошибка: ' + data.error, 'error');
        }
    } catch (error) {
        console.error('Ошибка использования способности:', error);
        showNotification('Ошибка соединения с сервером', 'error');
    }
}

// Обновление UI при получении новых данных
async function updatePlayerUI(playerData) {
    currentPlayer = { ...currentPlayer, ...playerData };
    updateStatsUI();
    updateInventoryUI();
    updateAbilitiesUI();
    updatePassivesUI();
    updateEffectsUI(); 
    updateHistoryUI();
}

// Обновление интерфейса пассивок
function updatePassivesUI() {
    if (!currentPlayer || !currentPlayer.passives) return;
    
    const container = document.getElementById('passivesList');
    if (!container) return;
    
    container.innerHTML = '';
    
    currentPlayer.passives.forEach(passive => {
        const passiveElement = document.createElement('div');
        passiveElement.className = 'card passive-item';
        passiveElement.setAttribute('data-passive-id', passive.id);
        passiveElement.innerHTML = `
            <h3>${passive.name}</h3>
            <p>${passive.description}</p>
            <div class="card-footer">
                <div class="effect-info">${passive.effect || 'Постоянный эффект'}</div>
                <div class="passive-badge">Пассивка</div>
            </div>
        `;
        
        container.appendChild(passiveElement);
    });
    
    // Если пассивок нет
    if (currentPlayer.passives.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <h3>Пассивных способностей нет</h3>
                <p>Попросите Мастера добавить вам пассивные способности</p>
            </div>
        `;
    }
}

// Функция отображения истории
function updateHistoryUI() {
    if (!currentPlayer) return;
    
    const container = document.getElementById('historyText');
    if (!container) return;
    
    const history = currentPlayer.history || "История персонажа ещё не написана.";
    
    container.innerHTML = `
        <div class="history-card">
            <div class="history-content">
                <p>${formatHistoryText(history)}</p>
            </div>
        </div>
    `;
}

// Функция форматирования текста истории
function formatHistoryText(text) {
    if (!text) return 'История персонажа ещё не написана.';
    
    // Заменяем переносы строк на HTML-теги
    return text.replace(/\n/g, '<br>')
               .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
               .replace(/\*(.*?)\*/g, '<em>$1</em>');
}

// Функция для показа уведомлений
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'error' ? '#f44336' : type === 'success' ? '#4CAF50' : '#2196F3'};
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

// Добавляем анимации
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
    
    .history-content {
        padding: 20px;
        max-height: 400px;
        overflow-y: auto;
        background: #2d3748;
        border-radius: 10px;
        margin: 20px 0;
    }
    
    .history-text {
        line-height: 1.6;
        color: #e2e8f0;
        font-size: 16px;
    }
    
    .history-card {
        background: #374151;
        padding: 20px;
        border-radius: 8px;
        border-left: 4px solid #4cc9f0;
    }
    
    .history-meta {
        text-align: center;
        color: #94a3b8;
        font-size: 14px;
        margin-top: 20px;
        font-style: italic;
    }
    
    .use-btn {
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white;
        border: none;
        padding: 8px 16px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 14px;
        transition: transform 0.2s, opacity 0.2s;
    }
    
    .use-btn:hover {
        transform: translateY(-2px);
        opacity: 0.9;
    }
    
    .use-btn:disabled {
        background: #6c757d;
        cursor: not-allowed;
        transform: none;
    }
`;
document.head.appendChild(style);