const express = require('express');
const socketIo = require('socket.io');
const fs = require('fs').promises;
const path = require('path');
const http = require('http');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const DATA_PATH = path.join(__dirname, 'data/players.json');
const PLAYERS_FILE = path.join(DATA_PATH, 'players.json');
const PROFILES_FILE = path.join(DATA_PATH, 'saved_profiles.json');
const PUBLIC_PATH = path.join(__dirname, '../public'); // ← ВАЖНО: объявить ДО использования!

// Middleware для парсинга JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Middleware для статических файлов (теперь PUBLIC_PATH определена)
app.use(express.static(PUBLIC_PATH));

// Middleware для логирования запросов (опционально)
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
    if (req.method === 'POST' || req.method === 'PUT') {
        console.log('Body:', req.body);
    }
    next();
});

// ========== ДАННЫЕ И ИНИЦИАЛИЗАЦИЯ ==========
let playersData = {
    players: [],
    enemies: [], // Добавляем массив врагов
    logs: [],
    adminPassword: "dm123"
};

// Функция создания нового игрока
function createNewPlayer(name, gender) {
    const avatarColors = {
        male: ['#4cc9f0', '#3a86ff', '#4361ee', '#7209b7', '#560bad'],
        female: ['#f72585', '#b5179e', '#7209b7', '#560bad', '#480ca8']
    };
    
    const genderColors = avatarColors[gender] || avatarColors.male;
    const randomColor = genderColors[Math.floor(Math.random() * genderColors.length)];
    
    return {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        name: name || "Игрок",
        gender: gender || "male",
        history: "История персонажа ещё не написана.",
        avatar: `/images/avatars/${gender || 'male'}/warrior.png`,
        avatarColor: randomColor,
        stats: {
            str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10
        },
        hp: 20,
        maxHp: 20,
        armor: 10,
        inventory: [
            {
                id: "potion_health_" + Date.now(),
                name: "Зелье здоровья",
                description: "Восстанавливает 10 HP",
                isConsumable: true,
                effect: { hp: 10 },
                quantity: 2
            },
            {
                id: "potion_mana_" + Date.now(),
                name: "Зелье маны",
                description: "Восстанавливает ману",
                isConsumable: true,
                effect: { mana: 10 },
                quantity: 1
            }
        ],
        abilities: [
            {
                id: "attack_" + Date.now(),
                name: "Мощный удар",
                description: "Наносит урон противнику",
                cooldownCurrent: 0,
                cooldownTotal: 2,
                effect: "Наносит 1d8+2 урона"
            },
            {
                id: "heal_" + Date.now(),
                name: "Лечение",
                description: "Лечит 1d6+2 HP",
                cooldownCurrent: 0,
                cooldownTotal: 3,
                effect: "Восстанавливает 1d6+2 HP"
            }
        ],
        passives: [
            {
                id: "passive_" + Date.now(),
                name: "Устойчивость",
                description: "+2 к броне",
                effect: "armor +2"
            }
        ],
        sessionId: null,
        createdAt: new Date().toISOString(),
        lastUpdated: new Date().toISOString()
    };
}

// Вспомогательные функции для работы с игроками
function getPlayerById(playerId) {
    return playersData.players.find(p => p.id === playerId);
}

function updatePlayer(playerId, updates) {
    const playerIndex = playersData.players.findIndex(p => p.id === playerId);
    if (playerIndex !== -1) {
        playersData.players[playerIndex] = { 
            ...playersData.players[playerIndex], 
            ...updates 
        };
        saveData();
        return playersData.players[playerIndex];
    }
    return null;
}

// Функции для работы с инвентарем
function addItemToPlayer(playerId, item) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    const existingItem = player.inventory.find(i => i.id === item.id);
    if (existingItem) {
        existingItem.quantity += item.quantity || 1;
    } else {
        player.inventory.push({
            ...item,
            quantity: item.quantity || 1
        });
    }
    
    saveData();
    return player;
}

function removeItemFromPlayer(playerId, itemId, quantity = 1) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    const itemIndex = player.inventory.findIndex(i => i.id === itemId);
    if (itemIndex !== -1) {
        if (player.inventory[itemIndex].quantity <= quantity) {
            player.inventory.splice(itemIndex, 1);
        } else {
            player.inventory[itemIndex].quantity -= quantity;
        }
        saveData();
    }
    return player;
}

// Функции для работы со способностями
function addAbilityToPlayer(playerId, ability) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    player.abilities.push({
        ...ability,
        cooldownCurrent: 0
    });
    
    saveData();
    return player;
}

function removeAbilityFromPlayer(playerId, abilityId) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    const abilityIndex = player.abilities.findIndex(a => a.id === abilityId);
    if (abilityIndex !== -1) {
        player.abilities.splice(abilityIndex, 1);
        saveData();
    }
    return player;
}

function updateAbilityCooldown(playerId, abilityId, cooldownCurrent) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    const ability = player.abilities.find(a => a.id === abilityId);
    if (ability) {
        ability.cooldownCurrent = cooldownCurrent;
        saveData();
    }
    return player;
}

// Функции для работы с пассивками
function addPassiveToPlayer(playerId, passive) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    player.passives.push(passive);
    saveData();
    return player;
}

function removePassiveFromPlayer(playerId, passiveId) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    const passiveIndex = player.passives.findIndex(p => p.id === passiveId);
    if (passiveIndex !== -1) {
        player.passives.splice(passiveIndex, 1);
        saveData();
    }
    return player;
}

// Функция для логирования
function addLog(message, type = 'system') {
    // Добавляем в конец — чтобы новые логи были снизу
    if (!playersData.logs) playersData.logs = [];

    playersData.logs.push({
        timestamp: new Date().toISOString(),
        message,
        type
    });

    // Ограничиваем количество логов (последние 100)
    if (playersData.logs.length > 100) {
        playersData.logs = playersData.logs.slice(-100); // последние 100
    }

    // Посылаем всем клиентам обновлённый список логов
    try {
        io.emit('logsUpdate', playersData.logs);
    } catch (err) {
        console.error('Error emitting logsUpdate:', err);
    }

    // Сохраняем данные асинхронно (не блокируем основной поток)
    // (saveData возвращает промис, если в вашей реализации нет - просто вызовите saveData())
    try {
        const p = saveData();
        if (p && typeof p.catch === 'function') {
            p.catch(err => console.error('Ошибка сохранения данных после addLog:', err));
        }
    } catch (err) {
        console.error('Ошибка вызова saveData в addLog:', err);
    }

    // Возвращаем добавленный лог (последний элемент)
    return playersData.logs[playersData.logs.length - 1];
}


function createPlayerItem(name, description, effect, quantity = 1, isConsumable = true) {
    return {
        id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description: description || "Нет описания",
        effect: effect || "Нет эффекта",
        quantity,
        isConsumable
    };
}

function createPlayerAbility(name, description, effect, cooldownTotal = 0) {
    return {
        id: `ability_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description: description || "Нет описания",
        effect: effect || "Нет эффекта",
        cooldownTotal,
        cooldownCurrent: 0
    };
}

function createPlayerPassive(name, description, effect) {
    return {
        id: `passive_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description: description || "Нет описания",
        effect: effect || "Нет эффекта"
    };
}

// Функция для создания врага
function createEnemy(name, difficulty = 'medium') {
    const difficulties = {
        easy: { hp: 30, maxHp: 30, armor: 5, stats: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } },
        medium: { hp: 50, maxHp: 50, armor: 10, stats: { str: 12, dex: 12, con: 12, int: 12, wis: 12, cha: 12 } },
        hard: { hp: 100, maxHp: 100, armor: 15, stats: { str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16 } },
        boss: { hp: 200, maxHp: 200, armor: 20, stats: { str: 20, dex: 20, con: 20, int: 20, wis: 20, cha: 20 } }
    };

    const base = difficulties[difficulty] || difficulties.medium;
    
    return {
        id: `enemy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: name || `Враг ${playersData.enemies ? playersData.enemies.length + 1 : 1}`,
        type: 'enemy',
        difficulty: difficulty,
        hp: base.hp,
        maxHp: base.maxHp,
        armor: base.armor,
        stats: { ...base.stats },
        inventory: [],
        abilities: [],
        passives: [],
        effects: [], // Временные эффекты
        createdAt: new Date().toISOString()
    };
}

// Функция применения эффекта к игроку
function applyEffectToPlayer(playerId, effect) {
    const player = getPlayerById(playerId);
    if (!player) return null;
    
    if (!player.effects) player.effects = [];
    
    // Если эффект уже есть, обновляем его
    const existingEffectIndex = player.effects.findIndex(e => 
        e.source === effect.source && e.target === effect.target
    );
    
    if (existingEffectIndex !== -1) {
        player.effects[existingEffectIndex] = { ...effect, appliedAt: new Date().toISOString() };
    } else {
        player.effects.push({ ...effect, appliedAt: new Date().toISOString() });
    }
    
    // Применяем эффект немедленно
    if (effect.duration === 0) {
        // Постоянный эффект - применяем сразу
        applyImmediateEffect(player, effect);
    }
    
    saveData();
    return player;
}

// Функция для немедленного применения эффекта
function applyImmediateEffect(player, effect) {
    switch(effect.target) {
        case 'hp':
            player.hp = Math.max(0, Math.min(player.maxHp, player.hp + effect.value));
            break;
        case 'maxHp':
            player.maxHp = Math.max(1, player.maxHp + effect.value);
            // Корректируем текущее HP, если нужно
            if (player.hp > player.maxHp) {
                player.hp = player.maxHp;
            }
            break;
        case 'armor':
            player.armor = Math.max(0, player.armor + effect.value);
            break;
        case 'str':
        case 'dex':
        case 'con':
        case 'int':
        case 'wis':
        case 'cha':
            player.stats[effect.target] = Math.max(1, Math.min(30, player.stats[effect.target] + effect.value));
            break;
    }
}

// Функция для обработки конца хода
async function processEndTurn() {
    let updatedPlayers = [];
    
    for (let player of playersData.players) {
        let playerUpdated = false;
        
        // Уменьшаем КД способностей
        if (player.abilities && player.abilities.length > 0) {
            player.abilities.forEach(ability => {
                if (ability.cooldownCurrent > 0) {
                    ability.cooldownCurrent -= 1;
                    playerUpdated = true;
                }
            });
        }
        
        // Уменьшаем длительность временных эффектов
        if (player.effects && player.effects.length > 0) {
            const effectsToRemove = [];
            
            player.effects.forEach((effect, index) => {
                if (effect.duration > 0) {
                    effect.duration -= 1;
                    playerUpdated = true;
                    
                    // Если эффект закончился, удаляем его и отменяем
                    if (effect.duration <= 0) {
                        effectsToRemove.push({ index, effect });
                    }
                }
            });
            
            // Удаляем завершенные эффекты и отменяем их
            for (let { index, effect } of effectsToRemove.reverse()) {
                player.effects.splice(index, 1);
                // Отменяем эффект (обратное действие)
                reverseEffect(player, effect);
            }
        }
        
        if (playerUpdated) {
            player.lastUpdated = new Date().toISOString();
            updatedPlayers.push(player);
        }
    }
    
    if (updatedPlayers.length > 0) {
        await saveData();
        io.emit('playersUpdate', playersData.players);
    }
    
    // Добавляем лог и отправляем обновление
    addLog('Завершен ход', 'system');
    io.emit('logsUpdate', playersData.logs); // Добавляем эту строку
    
    return updatedPlayers;
}

// Функция для отмены эффекта
function reverseEffect(player, effect) {
    switch(effect.target) {
        case 'hp':
            // Не отменяем изменение HP, так как это было временное восстановление
            break;
        case 'maxHp':
            player.maxHp = Math.max(1, player.maxHp - effect.value);
            break;
        case 'armor':
            player.armor = Math.max(0, player.armor - effect.value);
            break;
        case 'str':
        case 'dex':
        case 'con':
        case 'int':
        case 'wis':
        case 'cha':
            player.stats[effect.target] = Math.max(1, Math.min(30, player.stats[effect.target] - effect.value));
            break;
    }
}

// Функция для обработки конца дня
async function processEndDay() {
    let updatedPlayers = [];
    
    for (let player of playersData.players) {
        let playerUpdated = false;
        
        // Сбрасываем КД способностей
        if (player.abilities && player.abilities.length > 0) {
            player.abilities.forEach(ability => {
                if (ability.cooldownCurrent > 0) {
                    ability.cooldownCurrent = 0;
                    playerUpdated = true;
                }
            });
        }
        
        // Удаляем все временные эффекты
        if (player.effects && player.effects.length > 0) {
            // Отменяем все эффекты перед удалением
            player.effects.forEach(effect => {
                if (effect.duration > 0) {
                    reverseEffect(player, effect);
                }
            });
            
            player.effects = player.effects.filter(effect => effect.duration === 0);
            playerUpdated = true;
        }
        
        // Сбрасываем счетчик отдыха
        if (player.restCount !== undefined && player.restCount > 0) {
            player.restCount = 0;
            playerUpdated = true;
        }
        
        if (playerUpdated) {
            player.lastUpdated = new Date().toISOString();
            updatedPlayers.push(player);
        }
    }
    
    if (updatedPlayers.length > 0) {
        await saveData();
        io.emit('playersUpdate', playersData.players);
    }
    
    // Добавляем лог и отправляем обновление
    addLog('Завершен день', 'system');
    io.emit('logsUpdate', playersData.logs); // Добавляем эту строку
    
    return updatedPlayers;
}

// Функция для отдыха
async function processRest(playerIds) {
    let updatedPlayers = [];
    
    for (let playerId of playerIds) {
        const player = getPlayerById(playerId);
        if (!player) continue;
        
        // Проверяем, можно ли отдыхать (максимум 2 раза в день)
        if (player.restCount === undefined) player.restCount = 0;
        
        if (player.restCount >= 2) {
            addLog(`Игрок ${player.name} уже отдохнул максимальное количество раз сегодня`, 'system');
            continue;
        }
        
        // Восстанавливаем 50% HP
        const healAmount = Math.floor(player.maxHp * 0.5);
        const newHP = Math.min(player.maxHp, player.hp + healAmount);
        const actualHeal = newHP - player.hp;
        
        player.hp = newHP;
        player.restCount += 1;
        player.lastUpdated = new Date().toISOString();
        
        updatedPlayers.push(player);
        
        addLog(`Игрок ${player.name} отдохнул и восстановил ${actualHeal} HP (${player.restCount}/2 отдыхов сегодня)`, 'system');
    }
    
    if (updatedPlayers.length > 0) {
        await saveData();
        io.emit('playersUpdate', playersData.players);
    }
    
    // Отправляем обновление логов
    io.emit('logsUpdate', playersData.logs); // Добавляем эту строку
    
    return updatedPlayers;
}

// Загрузка данных из файла
async function loadData() {
    try {
        const data = await fs.readFile(DATA_PATH, 'utf-8');
        playersData = JSON.parse(data);
        console.log('Данные игроков загружены');
    } catch (error) {
        console.log('Созданы новые данные');
    }
}

// Сохранение данных в файл
async function saveData() {
    try {
        // Создаем директорию data, если её нет
        const dataDir = path.join(__dirname, 'data');
        try {
            await fs.access(dataDir);
        } catch {
            await fs.mkdir(dataDir, { recursive: true });
        }
        
        await fs.writeFile(DATA_PATH, JSON.stringify(playersData, null, 2));
        console.log('Данные игроков сохранены');
    } catch (error) {
        console.error('Ошибка сохранения данных:', error);
    }
}

// Вспомогательная функция для быстрого изменения HP
function quickChangeHP(playerId, amount) {
    const player = playersData.players.find(p => p.id === playerId);
    if (player) {
        let newHP = player.hp + amount;
        newHP = Math.max(0, Math.min(newHP, player.maxHp));
        player.hp = newHP;
        
        // Обновляем время последнего изменения
        player.lastUpdated = new Date().toISOString();
        
        saveData();
        return newHP;
    }
    return null;
}

// ========== СИСТЕМА СОХРАНЕНИЯ ==========

// Путь для сохранения профилей игроков
const SAVED_PROFILES_PATH = path.join(__dirname, 'data/saved_profiles.json');

// Функция загрузки сохранённых профилей
async function loadSavedProfiles() {
    try {
        const dataDir = path.join(__dirname, 'data');
        
        // Создаем директорию, если её нет
        try {
            await fs.access(dataDir);
        } catch {
            await fs.mkdir(dataDir, { recursive: true });
            console.log('Создана директория для данных:', dataDir);
        }
        
        // Создаем файл профилей, если его нет
        try {
            await fs.access(SAVED_PROFILES_PATH);
            const data = await fs.readFile(SAVED_PROFILES_PATH, 'utf-8');
            
            // Проверяем, что файл не пустой и содержит валидный JSON
            if (!data.trim()) {
                console.log('Файл профилей пустой, создаем новый');
                await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify({}));
                return {};
            }
            
            const profiles = JSON.parse(data);
            console.log(`Загружено ${Object.keys(profiles).length} сохраненных профилей`);
            return profiles;
            
        } catch {
            // Создаем пустой файл с объектом профилей
            await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify({}));
            console.log('Создан файл сохраненных профилей');
            return {};
        }
        
    } catch (error) {
        console.error('Ошибка загрузки профилей:', error);
        return {};
    }
}

// Функция сохранения профиля (только для админа)
async function savePlayerProfileAdmin(playerId) {
    try {
        const player = playersData.players.find(p => p.id === playerId);
        if (!player) {
            throw new Error('Игрок не найден');
        }
        
        const profiles = await loadSavedProfiles();
        
        // Сохраняем только необходимые данные
        const profile = {
            id: player.id,
            name: player.name,
            gender: player.gender,
            avatarColor: player.avatarColor,
            stats: { ...player.stats },
            hp: player.hp,
            maxHp: player.maxHp,
            armor: player.armor,
            inventory: player.inventory ? [...player.inventory] : [],
            abilities: player.abilities ? [...player.abilities] : [],
            passives: player.passives ? [...player.passives] : [],
            history: player.history || "История персонажа ещё не написана.",
            effects: player.effects ? [...player.effects] : [],
            restCount: player.restCount || 0,
            createdAt: player.createdAt,
            lastUpdated: new Date().toISOString(),
            savedAt: new Date().toISOString(),
            savedBy: 'admin'
        };
        
        profiles[player.id] = profile;
        
        // Создаем директорию если её нет
        const dataDir = path.join(__dirname, 'data');
        try {
            await fs.access(dataDir);
        } catch {
            await fs.mkdir(dataDir, { recursive: true });
        }
        
        await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify(profiles, null, 2));
        console.log(`Профиль игрока ${player.name} сохранён администратором`);
        return { success: true, profile };
    } catch (error) {
        console.error('Ошибка сохранения профиля:', error);
        return { success: false, error: error.message };
    }
}

// Функция загрузки профиля по ID
async function loadPlayerProfile(playerId) {
    try {
        const profiles = await loadSavedProfiles();
        return profiles[playerId] || null;
    } catch (error) {
        console.error('Ошибка загрузки профиля:', error);
        return null;
    }
}

// Функция поиска профиля по имени
async function findProfileByName(name) {
    try {
        const profiles = await loadSavedProfiles();
        for (const playerId in profiles) {
            if (profiles[playerId].name === name) {
                return profiles[playerId];
            }
        }
        return null;
    } catch (error) {
        console.error('Ошибка поиска профиля:', error);
        return null;
    }
}

// API: Сохранение профиля игрока (только для админа)
app.post('/api/admin/player/:id/save', async (req, res) => {
    try {
        const { id } = req.params;
        console.log('Сохранение профиля для игрока ID:', id);
        
        const player = playersData.players.find(p => p.id === id);
        if (!player) {
            return res.status(404).json({ success: false, error: 'Игрок не найден' });
        }
        
        const profiles = await loadSavedProfiles();
        
        // Сохраняем только необходимые данные
        const profile = {
            id: player.id,
            name: player.name,
            gender: player.gender,
            avatarColor: player.avatarColor,
            stats: { ...player.stats },
            hp: player.hp,
            maxHp: player.maxHp,
            armor: player.armor,
            inventory: player.inventory ? [...player.inventory] : [],
            abilities: player.abilities ? [...player.abilities] : [],
            passives: player.passives ? [...player.passives] : [],
            history: player.history || "История персонажа ещё не написана.",
            effects: player.effects ? [...player.effects] : [],
            restCount: player.restCount || 0,
            createdAt: player.createdAt,
            lastUpdated: new Date().toISOString(),
            savedAt: new Date().toISOString(),
            savedBy: 'admin'
        };
        
        profiles[player.id] = profile;
        
        await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify(profiles, null, 2));
        console.log(`Профиль игрока ${player.name} сохранён администратором`);
        
        addLog(`Админ сохранил профиль игрока ${player.name}`, 'admin');
        res.json({ success: true, message: 'Профиль сохранён', profile });
        
    } catch (error) {
        console.error('Ошибка сохранения профиля:', error);
        res.status(500).json({ success: false, error: `Ошибка сохранения профиля: ${error.message}` });
    }
});

// API: Восстановление профиля (только для админа)
app.post('/api/admin/profile/restore', async (req, res) => {
    const { profileId } = req.body;
            
    if (!profileId) {
        return res.status(400).json({ 
            success: false, 
            error: 'Не указан ID профиля' 
        });
    }

    try {
        // Проверяем тело запроса
        if (!req.body || Object.keys(req.body).length === 0) {
            console.log('Тело запроса восстановления профиля отсутствует');
            return res.status(400).json({ success: false, error: 'Тело запроса отсутствует' });
        }
        
        console.log('Тело запроса восстановления профиля:', JSON.stringify(req.body));
        
        
        
        const profiles = await loadSavedProfiles();
        const profile = profiles[profileId];
        
        if (!profile) {
            return res.status(404).json({ success: false, error: 'Профиль не найден' });
        }
        
        console.log('Найден профиль для восстановления:', profile.name);
        
        // Проверяем, есть ли уже игрок с таким ID
        const existingPlayerIndex = playersData.players.findIndex(p => p.id === profileId);
        
        if (existingPlayerIndex !== -1) {
            // Обновляем существующего игрока
            playersData.players[existingPlayerIndex] = {
                ...playersData.players[existingPlayerIndex],
                ...profile,
                sessionId: null, // Сбрасываем сессию
                lastUpdated: new Date().toISOString()
            };
        } else {
            // Создаем нового игрока из профиля
            playersData.players.push({
                ...profile,
                sessionId: null,
                lastUpdated: new Date().toISOString()
            });
        }
        
        await saveData();
        
        const player = playersData.players.find(p => p.id === profileId);
        
        addLog(`Админ восстановил профиль игрока ${player.name}`, 'admin');
        io.emit('playersUpdate', playersData.players);
        
        res.json({ 
            success: true, 
            message: 'Профиль восстановлен',
            player: {
                id: player.id,
                name: player.name,
                gender: player.gender
            }
        });
        
    } catch (error) {
        console.error('Ошибка восстановления профиля:', error);
        res.status(500).json({ 
            success: false, 
            error: `Ошибка сервера: ${error.message}` 
        });
    }
});

// API: Получение списка сохранённых профилей (только для админа)
app.get('/api/admin/profiles', async (req, res) => {
    try {
        const profiles = await loadSavedProfiles();
        const profilesList = Object.values(profiles).map(p => ({
            id: p.id,
            name: p.name,
            gender: p.gender,
            avatarColor: p.avatarColor,
            savedAt: p.savedAt,
            savedBy: p.savedBy || 'unknown'
        }));
        
        res.json(profilesList);
    } catch (error) {
        console.error('Ошибка получения списка профилей:', error);
        res.status(500).json({ error: 'Ошибка сервера при загрузке профилей' });
    }
});

// API: Удаление сохранённого профиля (только для админа)
app.delete('/api/admin/profile/:id', async (req, res) => {
    try {
        const { id } = req.params;
        console.log('Удаление профиля ID:', id);
        
        const profiles = await loadSavedProfiles();
        
        if (!profiles[id]) {
            return res.status(404).json({ success: false, error: 'Профиль не найден' });
        }
        
        const profileName = profiles[id].name;
        delete profiles[id];
        
        await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify(profiles, null, 2));
        
        addLog(`Админ удалил сохранённый профиль игрока ${profileName}`, 'admin');
        res.json({ success: true, message: 'Профиль удалён' });
        
    } catch (error) {
        console.error('Ошибка удаления профиля:', error);
        res.status(500).json({ success: false, error: `Ошибка удаления профиля: ${error.message}` });
    }
});

// API: Массовое сохранение всех игроков
app.post('/api/admin/players/backup', async (req, res) => {
    try {
        console.log('Массовое сохранение всех игроков');
        
        let savedCount = 0;
        let errorCount = 0;
        
        for (const player of playersData.players) {
            try {
                // Используем ту же логику, что и в savePlayerProfileAdmin
                const profiles = await loadSavedProfiles();
                
                const profile = {
                    id: player.id,
                    name: player.name,
                    gender: player.gender,
                    avatarColor: player.avatarColor,
                    stats: { ...player.stats },
                    hp: player.hp,
                    maxHp: player.maxHp,
                    armor: player.armor,
                    inventory: player.inventory ? [...player.inventory] : [],
                    abilities: player.abilities ? [...player.abilities] : [],
                    passives: player.passives ? [...player.passives] : [],
                    history: player.history || "История персонажа ещё не написана.",
                    effects: player.effects ? [...player.effects] : [],
                    restCount: player.restCount || 0,
                    createdAt: player.createdAt,
                    lastUpdated: new Date().toISOString(),
                    savedAt: new Date().toISOString(),
                    savedBy: 'admin'
                };
                
                profiles[player.id] = profile;
                
                await fs.writeFile(SAVED_PROFILES_PATH, JSON.stringify(profiles, null, 2));
                savedCount++;
                
            } catch (error) {
                errorCount++;
                console.error(`Ошибка сохранения игрока ${player.name}:`, error);
            }
            
            // Небольшая задержка между запросами
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        addLog(`Админ сохранил профили всех игроков (${savedCount} успешно, ${errorCount} ошибок)`, 'admin');
        res.json({ success: true, savedCount, errorCount });
        
    } catch (error) {
        console.error('Ошибка массового сохранения:', error);
        res.status(500).json({ success: false, error: `Ошибка массового сохранения: ${error.message}` });
    }
});

// API: Расширенное создание врага
app.post('/api/enemy/create/advanced', async (req, res) => {
    try {
        // Проверяем тело запроса
        if (!req.body || Object.keys(req.body).length === 0) {
            console.log('Тело запроса создания врага отсутствует или пустое');
            return res.status(400).json({ success: false, error: 'Тело запроса отсутствует' });
        }
        
        console.log('Тело запроса создания врага:', JSON.stringify(req.body));
        
        const { name, difficulty = 'custom', hp = 50, maxHp = 50, armor = 10, stats = {}, description = '' } = req.body;
        
        if (!name) {
            return res.status(400).json({ success: false, error: 'Не указано имя врага' });
        }
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemy = {
            id: `enemy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            name: name || `Враг ${playersData.enemies.length + 1}`,
            type: 'enemy',
            difficulty: difficulty || 'custom',
            hp: parseInt(hp) || 50,
            maxHp: parseInt(maxHp) || 50,
            armor: parseInt(armor) || 10,
            stats: {
                str: parseInt(stats.str) || 10,
                dex: parseInt(stats.dex) || 10,
                con: parseInt(stats.con) || 10,
                int: parseInt(stats.int) || 10,
                wis: parseInt(stats.wis) || 10,
                cha: parseInt(stats.cha) || 10
            },
            description: description || '',
            inventory: [],
            abilities: [],
            passives: [],
            effects: [],
            createdAt: new Date().toISOString()
        };
        
        playersData.enemies.push(enemy);
        await saveData();
        
        addLog(`Создан враг (расширенный): ${enemy.name}`, 'admin');
        io.emit('enemiesUpdate', playersData.enemies);
        res.json({ success: true, enemy });
    } catch (error) {
        console.error('Ошибка создания врага (расширенный):', error);
        res.status(500).json({ success: false, error: `Ошибка создания врага: ${error.message}` });
    }
});

// API: Нанесение урона врагу
app.post('/api/enemy/:id/damage', async (req, res) => {
    const { id } = req.params;
    const { damage } = req.body;
        
    // Проверка наличия данных
    if (!damage || isNaN(damage)) {
        return res.status(400).json({ 
            success: false, 
            error: 'Некорректное значение урона' 
        });
    }

    try {
        // Проверяем тело запроса
        if (!req.body || Object.keys(req.body).length === 0) {
            console.log('Тело запроса нанесения урона отсутствует');
            return res.status(400).json({ success: false, error: 'Тело запроса отсутствует' });
        }
        
        console.log('Тело запроса нанесения урона:', JSON.stringify(req.body));
                        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemy = playersData.enemies[enemyIndex];
            const damageAmount = parseInt(damage) || 0;
            
            if (damageAmount <= 0) {
                return res.status(400).json({ success: false, error: 'Урон должен быть положительным числом' });
            }
            
            // Наносим урон, но не ниже 0
            const newHP = Math.max(0, enemy.hp - damageAmount);
            const actualDamage = enemy.hp - newHP;
            
            enemy.hp = newHP;
            enemy.lastUpdated = new Date().toISOString();
            
            await saveData();
            
            // Логируем нанесение урона
            addLog(`Врагу "${enemy.name}" нанесено ${actualDamage} урона`, 'admin');
            
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ 
                success: true, 
                hp: enemy.hp,
                damage: actualDamage,
                message: `Нанесено ${actualDamage} урона`
            });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка нанесения урона врагу:', error);
        res.status(500).json({ success: false, error: `Ошибка нанесения урона: ${error.message}` });
    }
});

// Сохраняем оригинальную функцию saveData
const originalSaveData = saveData;

// Инициализация данных
async function initData() {
    await loadData();
}

// Маршруты
app.get('/', (req, res) => {
    res.sendFile(path.join(PUBLIC_PATH, 'index.html'));
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(PUBLIC_PATH, 'admin.html'));
});

app.get('/game', (req, res) => {
    res.sendFile(path.join(PUBLIC_PATH, 'game.html'));
});

// API: Получение всех игроков (только для админа)
app.get('/api/players', async (req, res) => {
    const data = JSON.parse(await fs.readFile(DATA_PATH, 'utf-8'));
    res.json(data.players);
});

// API: Аутентификация админа
app.post('/api/admin/login', (req, res) => {
    console.log('Admin login attempt:', req.body);
    const { password } = req.body;
    
    if (!password) {
        return res.status(400).json({ 
            success: false, 
            error: 'Пароль не указан' 
        });
    }
    
    // Загружаем данные для проверки пароля
    const data = require('./data/player.json');
    
    if (password === data.adminPassword) {
        return res.json({ 
            success: true, 
            message: 'Аутентификация успешна' 
        });
    } else {
        return res.status(401).json({ 
            success: false, 
            error: 'Неверный пароль' 
        });
    }
});

// API: Вход игрока (выбор свободного персонажа)
app.post('/api/player/login', async (req, res) => {
    try {
        const { name, gender } = req.body;
        
        if (!name || name.trim() === '') {
            return res.status(400).json({ 
                success: false, 
                error: 'Введите имя игрока' 
            });
        }
        
        const trimmedName = name.trim();
        
        console.log(`[LOGIN] Поиск игрока с именем: ${trimmedName}`);
        
        // Ищем игрока с таким же именем
        let player = playersData.players.find(p => p.name === trimmedName);
        
        if (player) {
            // Игрок найден
            console.log(`[LOGIN] Найден существующий игрок: ${player.name}, sessionId: ${player.sessionId}`);
            
            // Проверяем, не в сети ли он
            if (player.sessionId) {
                // Игрок в сети - показываем доступные карточки
                const availablePlayers = playersData.players.filter(p => !p.sessionId);
                
                return res.status(200).json({ 
                    success: false, 
                    needsSelection: true,
                    message: `Игрок "${trimmedName}" уже в игре. Выберите другую карточку.`,
                    availablePlayers: availablePlayers.map(p => ({
                        id: p.id,
                        name: p.name,
                        gender: p.gender,
                        avatar: p.avatar,
                        hp: p.hp,
                        maxHp: p.maxHp,
                        armor: p.armor,
                        stats: p.stats
                    }))
                });
            }
            
            // Игрок не в сети - входим в его карточку
            const playerIndex = playersData.players.findIndex(p => p.id === player.id);
            if (playerIndex !== -1) {
                // Обновляем пол и аватар, если указан
                if (gender && ['male', 'female'].includes(gender)) {
                    playersData.players[playerIndex].gender = gender;
                    playersData.players[playerIndex].avatar = `/images/avatars/${gender}/warrior.png`;
                    
                    // Обновляем цвет аватарки
                    const avatarColors = {
                        male: ['#4cc9f0', '#3a86ff', '#4361ee', '#7209b7', '#560bad'],
                        female: ['#f72585', '#b5179e', '#7209b7', '#560bad', '#480ca8']
                    };
                    const genderColors = avatarColors[gender] || avatarColors.male;
                    const randomColor = genderColors[Math.floor(Math.random() * genderColors.length)];
                    playersData.players[playerIndex].avatarColor = randomColor;
                }
                
                player = playersData.players[playerIndex];
                console.log(`[LOGIN] Игрок ${player.name} возвращается в свою карточку`);
            }
            
            // НЕ логируем вход здесь - это сделает WebSocket при playerAuth
            
            res.json({ 
                success: true, 
                directLogin: true,
                player: {
                    id: player.id,
                    name: player.name,
                    gender: player.gender,
                    avatar: player.avatar,
                    avatarColor: player.avatarColor,
                    hp: player.hp,
                    maxHp: player.maxHp,
                    armor: player.armor,
                    stats: player.stats
                }
            });
            
        } else {
            // Игрок не найден - показываем доступные карточки
            console.log(`[LOGIN] Игрок ${trimmedName} не найден, показываем доступные карточки`);
            
            const availablePlayers = playersData.players.filter(p => !p.sessionId);
            
            res.status(200).json({ 
                success: false, 
                needsSelection: true,
                message: `Карточка с именем "${trimmedName}" не найдена. Выберите доступную карточку.`,
                availablePlayers: availablePlayers.map(p => ({
                    id: p.id,
                    name: p.name,
                    gender: p.gender,
                    avatar: p.avatar,
                    hp: p.hp,
                    maxHp: p.maxHp,
                    armor: p.armor,
                    stats: p.stats
                }))
            });
        }
        
    } catch (error) {
        console.error('Ошибка входа игрока:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Ошибка сервера при входе' 
        });
    }
});

// API: Создание нового игрока (для администратора)
app.post('/api/player/create', (req, res) => {
    const { name, gender } = req.body;
    
    // Проверяем, есть ли игрок с таким именем
    let player = playersData.players.find(p => p.name === name);
    
    if (player) {
        // Если игрок уже существует, обновляем его
        const playerIndex = playersData.players.findIndex(p => p.id === player.id);
        if (playerIndex !== -1) {
            playersData.players[playerIndex].gender = gender || player.gender;
            playersData.players[playerIndex].avatar = `/images/avatars/${gender || player.gender}/warrior.png`;
            player = playersData.players[playerIndex];
            saveData();
            
            addLog(`Обновлен существующий игрок: ${name}`, 'system');
        }
    } else {
        // Создаем нового игрока
        player = createNewPlayer(name, gender);
        playersData.players.push(player);
        saveData();
        
        addLog(`Создан новый игрок: ${name}`, 'system');
    }
    
    // Отправляем обновление всем
    io.emit('playersUpdate', playersData.players);
    
    res.json({ 
        success: true, 
        player: {
            id: player.id,
            name: player.name,
            gender: player.gender,
            avatar: player.avatar,
            hp: player.hp,
            maxHp: player.maxHp,
            armor: player.armor,
            stats: player.stats
        }
    });
});

// API: Получение данных игрока по ID
app.get('/api/player/:id', (req, res) => {
    const player = playersData.players.find(p => p.id === req.params.id);
    
    if (player) {
        // Не отправляем sessionId клиенту
        const { sessionId, ...playerData } = player;
        res.json({ success: true, player: playerData });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Добавить предмет игроку
app.post('/api/player/:id/inventory', async (req, res) => {
    const { id } = req.params;
    const { name, description, effect, quantity = 1, isConsumable = true } = req.body;
    
    const item = createPlayerItem(name, description, effect, parseInt(quantity) || 1, isConsumable);
    const player = addItemToPlayer(id, item);
    
    if (player) {
        addLog(`Админ добавил предмет "${item.name}" игроку ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Удалить предмет у игрока
app.delete('/api/player/:id/inventory/:itemId', async (req, res) => {
    const { id, itemId } = req.params;
    const { quantity } = req.query;
    
    const player = removeItemFromPlayer(id, itemId, parseInt(quantity) || 1);
    if (player) {
        addLog(`Админ удалил предмет у игрока ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок или предмет не найден' });
    }
});

// API: Добавить способность игроку
app.post('/api/player/:id/abilities', async (req, res) => {
    const { id } = req.params;
    const { name, description, effect, cooldownTotal = 0 } = req.body;
    
    const ability = createPlayerAbility(name, description, effect, parseInt(cooldownTotal) || 0);
    const player = addAbilityToPlayer(id, ability);
    
    if (player) {
        addLog(`Админ добавил способность "${ability.name}" игроку ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Удалить способность у игрока
app.delete('/api/player/:id/abilities/:abilityId', async (req, res) => {
    const { id, abilityId } = req.params;
    
    const player = removeAbilityFromPlayer(id, abilityId);
    if (player) {
        addLog(`Админ удалил способность у игрока ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок или способность не найден' });
    }
});

// API: Добавить пассивную способность
app.post('/api/player/:id/passives', async (req, res) => {
    const { id } = req.params;
    const { name, description, effect } = req.body;
    
    const passive = createPlayerPassive(name, description, effect);
    const player = addPassiveToPlayer(id, passive);
    
    if (player) {
        addLog(`Админ добавил пассивную способность "${passive.name}" игроку ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Удалить пассивную способность
app.delete('/api/player/:id/passives/:passiveId', async (req, res) => {
    const { id, passiveId } = req.params;
    
    const player = removePassiveFromPlayer(id, passiveId);
    if (player) {
        addLog(`Админ удалил пассивную способность у игрока ${player.name}`, 'admin');
        // Добавьте эту строку:
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
    } else {
        res.status(404).json({ success: false, error: 'Игрок или способность не найден' });
    }
});

// API: Получить логи
app.get('/api/logs', async (req, res) => {
    res.json(playersData.logs);
});

// API: Обновление данных игрока
app.post('/api/player/:id/update', async (req, res) => {
    const { id } = req.params;
    const updates = req.body;
    
    console.log(`[UPDATE] Updating player ${id} with:`, updates);
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        try {
            const player = playersData.players[playerIndex];
            
            // Обновляем только разрешенные поля
            if (updates.hp !== undefined) {
                let newHP = parseInt(updates.hp);
                if (isNaN(newHP)) newHP = player.hp;
                player.hp = Math.max(0, Math.min(newHP, player.maxHp));
            }
            
            if (updates.maxHp !== undefined) {
                let newMaxHP = parseInt(updates.maxHp);
                if (isNaN(newMaxHP)) newMaxHP = player.maxHp;
                player.maxHp = Math.max(1, newMaxHP);
                // Корректируем текущее HP, если оно превышает новый максимум
                if (player.hp > player.maxHp) {
                    player.hp = player.maxHp;
                }
            }
            
            if (updates.armor !== undefined) {
                let newArmor = parseInt(updates.armor);
                if (isNaN(newArmor)) newArmor = player.armor;
                player.armor = Math.max(0, newArmor);
            }
            
            if (updates.stats) {
                Object.keys(updates.stats).forEach(stat => {
                    if (player.stats.hasOwnProperty(stat)) {
                        let value = parseInt(updates.stats[stat]);
                        if (isNaN(value)) value = player.stats[stat];
                        player.stats[stat] = Math.max(1, Math.min(30, value));
                    }
                });
            }
            
            // Обновляем время последнего изменения
            player.lastUpdated = new Date().toISOString();
            
            await saveData();
            
            // Логируем
            addLog(`Админ обновил данные игрока ${player.name}`, 'admin');
            
            // Отправляем обновление всем
            io.emit('playersUpdate', playersData.players);
            res.json({ 
                success: true, 
                player: player 
            });
        } catch (error) {
            console.error('Error updating player:', error);
            res.status(500).json({ success: false, error: 'Ошибка обновления данных' });
        }
    } else {
        console.log(`[UPDATE ERROR] Player ${id} not found`);
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Удаление игрока
app.delete('/api/player/:id', async (req, res) => {
    const { id } = req.params;
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        const playerName = playersData.players[playerIndex].name;
        playersData.players.splice(playerIndex, 1);
        saveData();
        
        // Логируем
        addLog(`Админ удалил игрока ${playerName}`, 'admin');
        
        // Отправляем обновление всем
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Очистка логов
app.delete('/api/logs/clear', async (req, res) => {
    playersData.logs = [];
    saveData();
    
    // Отправляем обновление всем
    io.emit('logsUpdate', playersData.logs);
    res.json({ success: true });
});

// API: Получение полных данных игрока (включая инвентарь и способности)
app.get('/api/player/:id/full', async (req, res) => {
    const player = playersData.players.find(p => p.id === req.params.id);
    
    if (player) {
        // Копируем объект игрока, удаляя sessionId для безопасности
        const { sessionId, ...playerData } = player;
        res.json({ success: true, player: playerData });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Изменение имени игрока
app.post('/api/player/:id/name', async (req, res) => {
    const { id } = req.params;
    const { name } = req.body;
    
    if (!name || name.trim() === '') {
        return res.status(400).json({ success: false, error: 'Имя не может быть пустым' });
    }
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        const oldName = playersData.players[playerIndex].name;
        playersData.players[playerIndex].name = name.trim();
        saveData();
        
        addLog(`Админ изменил имя игрока с "${oldName}" на "${name}"`, 'admin');
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Изменение пола игрока
app.post('/api/player/:id/gender', async (req, res) => {
    const { id } = req.params;
    const { gender } = req.body;
    
    if (!['male', 'female'].includes(gender)) {
        return res.status(400).json({ success: false, error: 'Некорректный пол' });
    }
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        playersData.players[playerIndex].gender = gender;
        // Обновляем аватар на основе пола
        playersData.players[playerIndex].avatar = `/images/avatars/${gender}/warrior.png`;
        saveData();
        
        addLog(`Админ изменил пол игрока ${playersData.players[playerIndex].name}`, 'admin');
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Изменение цвета аватарки
app.post('/api/player/:id/avatar-color', async (req, res) => {
    const { id } = req.params;
    const { color } = req.body;
    
    // Проверяем валидность цвета (hex или rgb)
    const isValidColor = /^#([0-9A-F]{3}){1,2}$/i.test(color) || 
                        /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/i.test(color);
    
    if (!isValidColor) {
        return res.status(400).json({ success: false, error: 'Некорректный цвет' });
    }
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        playersData.players[playerIndex].avatarColor = color;
        saveData();
        
        addLog(`Админ изменил цвет аватарки игрока ${playersData.players[playerIndex].name}`, 'admin');
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Массовое обновление характеристик
app.post('/api/player/:id/stats/bulk', async (req, res) => {
    const { id } = req.params;
    const stats = req.body;
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        // Обновляем только существующие характеристики
        Object.keys(stats).forEach(stat => {
            if (playersData.players[playerIndex].stats.hasOwnProperty(stat)) {
                playersData.players[playerIndex].stats[stat] = parseInt(stats[stat]) || 10;
            }
        });
        
        saveData();
        
        addLog(`Админ обновил характеристики игрока ${playersData.players[playerIndex].name}`, 'admin');
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, stats: playersData.players[playerIndex].stats });
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Быстрое изменение HP (увеличить/уменьшить)
app.post('/api/player/:id/hp/quick', async (req, res) => {
    const { id } = req.params;
    const { amount } = req.body;
    
    console.log(`[QUICK HP] Changing HP for player ${id} by ${amount}`);
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        const player = playersData.players[playerIndex];
        
        // Проверяем валидность amount
        const changeAmount = parseInt(amount);
        if (isNaN(changeAmount)) {
            return res.status(400).json({ success: false, error: 'Некорректное значение' });
        }
        
        // Вычисляем новое HP
        let newHP = player.hp + changeAmount;
        // Проверяем границы
        newHP = Math.max(0, Math.min(newHP, player.maxHp));
        
        // Сохраняем изменения
        player.hp = newHP;
        player.lastUpdated = new Date().toISOString();
        
        await saveData();
        
        // Логируем
        const action = changeAmount > 0 ? 'увеличил' : 'уменьшил';
        addLog(`Админ ${action} HP игрока ${player.name} на ${Math.abs(changeAmount)}`, 'admin');
        
        console.log(`[QUICK HP] Player ${player.name} HP changed from ${player.hp - changeAmount} to ${newHP}`);
        
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, hp: newHP });
    } else {
        console.log(`[QUICK HP ERROR] Player ${id} not found`);
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Конец хода
app.post('/api/turn/end', async (req, res) => {
    try {
        const updatedPlayers = await processEndTurn();
        addLog('Завершен ход', 'system');
        res.json({ success: true, updatedPlayers });
    } catch (error) {
        console.error('Ошибка завершения хода:', error);
        res.status(500).json({ success: false, error: 'Ошибка завершения хода' });
    }
});

// API: Конец дня
app.post('/api/day/end', async (req, res) => {
    try {
        const updatedPlayers = await processEndDay();
        addLog('Завершен день', 'system');
        res.json({ success: true, updatedPlayers });
    } catch (error) {
        console.error('Ошибка завершения дня:', error);
        res.status(500).json({ success: false, error: 'Ошибка завершения дня' });
    }
});

// API: Отдых для выбранных игроков
app.post('/api/players/rest', async (req, res) => {
    try {
        const { playerIds } = req.body;
        
        if (!playerIds || !Array.isArray(playerIds) || playerIds.length === 0) {
            return res.status(400).json({ success: false, error: 'Не выбраны игроки для отдыха' });
        }
        
        const updatedPlayers = await processRest(playerIds);
        res.json({ success: true, updatedPlayers });
    } catch (error) {
        console.error('Ошибка отдыха:', error);
        res.status(500).json({ success: false, error: 'Ошибка отдыха' });
    }
});

// API: Создание врага
app.post('/api/enemy/create', async (req, res) => {
    try {
        const { name, difficulty } = req.body;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemy = createEnemy(name, difficulty);
        playersData.enemies.push(enemy);
        await saveData();
        
        addLog(`Создан враг: ${enemy.name} (${difficulty})`, 'admin');
        io.emit('enemiesUpdate', playersData.enemies);
        res.json({ success: true, enemy });
    } catch (error) {
        console.error('Ошибка создания врага:', error);
        res.status(500).json({ success: false, error: 'Ошибка создания врага' });
    }
});

// API: Получение всех врагов
app.get('/api/enemies', async (req, res) => {
    if (!playersData.enemies) playersData.enemies = [];
    res.json(playersData.enemies);
});

// API: Удаление врага
app.delete('/api/enemy/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemyName = playersData.enemies[enemyIndex].name;
            playersData.enemies.splice(enemyIndex, 1);
            await saveData();
            
            addLog(`Удален враг: ${enemyName}`, 'admin');
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ success: true });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка удаления врага:', error);
        res.status(500).json({ success: false, error: 'Ошибка удаления врага' });
    }
});

// API: Быстрое изменение HP врага
app.post('/api/enemy/:id/hp/quick', async (req, res) => {
    try {
        const { id } = req.params;
        const { amount } = req.body;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemy = playersData.enemies[enemyIndex];
            const changeAmount = parseInt(amount) || 0;
            
            enemy.hp = Math.max(0, Math.min(enemy.maxHp, enemy.hp + changeAmount));
            await saveData();
            
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ success: true, hp: enemy.hp });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка изменения HP врага:', error);
        res.status(500).json({ success: false, error: 'Ошибка изменения HP врага' });
    }
});

// API: Добавление предмета врагу
app.post('/api/enemy/:id/inventory', async (req, res) => {
    try {
        const { id } = req.params;
        const itemData = req.body;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemy = playersData.enemies[enemyIndex];
            const item = createPlayerItem(
                itemData.name,
                itemData.description,
                itemData.effect,
                itemData.quantity || 1,
                itemData.isConsumable || true
            );
            
            if (!enemy.inventory) enemy.inventory = [];
            enemy.inventory.push(item);
            
            await saveData();
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ success: true, enemy });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка добавления предмета врагу:', error);
        res.status(500).json({ success: false, error: 'Ошибка добавления предмета врагу' });
    }
});

// API: Добавление способности врагу
app.post('/api/enemy/:id/abilities', async (req, res) => {
    try {
        const { id } = req.params;
        const abilityData = req.body;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemy = playersData.enemies[enemyIndex];
            const ability = createPlayerAbility(
                abilityData.name,
                abilityData.description,
                abilityData.effect,
                abilityData.cooldownTotal || 0
            );
            
            if (!enemy.abilities) enemy.abilities = [];
            enemy.abilities.push(ability);
            
            await saveData();
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ success: true, enemy });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка добавления способности врагу:', error);
        res.status(500).json({ success: false, error: 'Ошибка добавления способности врагу' });
    }
});

// API: Добавление эффекта игроку
app.post('/api/player/:id/effect', async (req, res) => {
    try {
        const { id } = req.params;
        const effect = req.body;
        
        const playerIndex = playersData.players.findIndex(p => p.id === id);
        if (playerIndex !== -1) {
            const player = playersData.players[playerIndex];
            
            if (!player.effects) {
                player.effects = [];
            }
            
            // Создаем ID для эффекта
            effect.id = `effect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            effect.appliedAt = new Date().toISOString();
            
            player.effects.push(effect);
            
            // Применяем немедленный эффект
            if (effect.duration === 0) {
                applyImmediateEffect(player, effect);
            }
            
            await saveData();
            
            addLog(`Добавлен эффект "${effect.name}" игроку ${player.name}`, 'admin');
            io.emit('playersUpdate', playersData.players);
            
            res.json({ success: true, player });
        } else {
            res.status(404).json({ success: false, error: 'Игрок не найден' });
        }
    } catch (error) {
        console.error('Ошибка добавления эффекта:', error);
        res.status(500).json({ success: false, error: 'Ошибка добавления эффекта' });
    }
});

// API: Получение доступных персонажей (без sessionId)
app.get('/api/players/available', (req, res) => {
    const availablePlayers = playersData.players.filter(p => !p.sessionId);
    res.json(availablePlayers);
});

// API: Выбор персонажа игроком
app.post('/api/player/select', async (req, res) => {
    try {
        const { characterId, name, gender } = req.body;
        
        // Находим карточку
        const playerIndex = playersData.players.findIndex(p => p.id === characterId);
        if (playerIndex === -1) {
            return res.status(404).json({ success: false, error: 'Карточка не найдена' });
        }
        
        const player = playersData.players[playerIndex];
        
        // Проверяем, свободна ли карточка
        if (player.sessionId) {
            return res.status(400).json({ success: false, error: 'Эта карточка уже занята' });
        }
        
        // Сохраняем оригинальное имя для лога
        const originalName = player.name;
        
        // Обновляем данные карточки
        playersData.players[playerIndex].name = name;
        playersData.players[playerIndex].gender = gender;
        playersData.players[playerIndex].avatar = `/images/avatars/${gender}/warrior.png`;
        
        // Обновляем цвет аватарки
        const avatarColors = {
            male: ['#4cc9f0', '#3a86ff', '#4361ee', '#7209b7', '#560bad'],
            female: ['#f72585', '#b5179e', '#7209b7', '#560bad', '#480ca8']
        };
        const genderColors = avatarColors[gender] || avatarColors.male;
        const randomColor = genderColors[Math.floor(Math.random() * genderColors.length)];
        playersData.players[playerIndex].avatarColor = randomColor;
        
        await saveData();
        
        console.log(`[SELECT] Игрок ${name} выбрал карточку ${originalName}`);
        
        res.json({ 
            success: true, 
            player: playersData.players[playerIndex] 
        });
        
    } catch (error) {
        console.error('Ошибка выбора карточки:', error);
        res.status(500).json({ success: false, error: 'Ошибка сервера' });
    }
});

app.get('/choose', (req, res) => {
    res.sendFile(path.join(PUBLIC_PATH, 'choose-character.html'));
});

// API: Использование предмета
app.post('/api/player/:id/use-item', async (req, res) => {
    try {
        const { id } = req.params;
        const { itemId } = req.body;
        
        const playerIndex = playersData.players.findIndex(p => p.id === id);
        if (playerIndex === -1) {
            return res.status(404).json({ success: false, error: 'Игрок не найден' });
        }
        
        const player = playersData.players[playerIndex];
        const itemIndex = player.inventory.findIndex(i => i.id === itemId);
        
        if (itemIndex === -1) {
            return res.status(404).json({ success: false, error: 'Предмет не найден' });
        }
        
        const item = player.inventory[itemIndex];
        
        // Применяем эффект предмета
        if (item.effect && item.effect.hp) {
            player.hp = Math.min(player.maxHp, player.hp + item.effect.hp);
            addLog(`Игрок ${player.name} использовал "${item.name}" и восстановил ${item.effect.hp} HP`, 'player');
        }
        
        // Уменьшаем количество или удаляем предмет
        if (item.quantity > 1) {
            item.quantity -= 1;
        } else {
            player.inventory.splice(itemIndex, 1);
        }
        
        player.lastUpdated = new Date().toISOString();
        await saveData();
        
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player });
        
    } catch (error) {
        console.error('Ошибка использования предмета:', error);
        res.status(500).json({ success: false, error: 'Ошибка использования предмета' });
    }
});

// API: Использование способности
app.post('/api/player/:id/use-ability', async (req, res) => {
    try {
        const { id } = req.params;
        const { abilityId } = req.body;
        
        const playerIndex = playersData.players.findIndex(p => p.id === id);
        if (playerIndex === -1) {
            return res.status(404).json({ success: false, error: 'Игрок не найден' });
        }
        
        const player = playersData.players[playerIndex];
        const abilityIndex = player.abilities.findIndex(a => a.id === abilityId);
        
        if (abilityIndex === -1) {
            return res.status(404).json({ success: false, error: 'Способность не найдена' });
        }
        
        const ability = player.abilities[abilityIndex];
        
        // Проверяем КД
        if (ability.cooldownCurrent > 0) {
            return res.status(400).json({ 
                success: false, 
                error: 'Способность на перезарядке', 
                cooldown: ability.cooldownCurrent 
            });
        }
        
        // Применяем эффект способности
        // Здесь можно добавить логику для разных способностей
        if (ability.name === "Лечение") {
            // Пример: восстановление случайного количества HP
            const healAmount = Math.floor(Math.random() * 6) + 1 + 2; // 1d6+2
            player.hp = Math.min(player.maxHp, player.hp + healAmount);
            addLog(`Игрок ${player.name} использовал "${ability.name}" и восстановил ${healAmount} HP`, 'player');
        } else if (ability.name === "Мощный удар") {
            // Пример: нанесение урона
            const damage = Math.floor(Math.random() * 8) + 1 + 2; // 1d8+2
            addLog(`Игрок ${player.name} использовал "${ability.name}" и нанёс ${damage} урона`, 'player');
        } else {
            addLog(`Игрок ${player.name} использовал "${ability.name}"`, 'player');
        }
        
        // Устанавливаем КД
        if (ability.cooldownTotal > 0) {
            ability.cooldownCurrent = ability.cooldownTotal;
        }
        
        player.lastUpdated = new Date().toISOString();
        await saveData();
        
        io.emit('playersUpdate', playersData.players);
        res.json({ success: true, player, ability });
        
    } catch (error) {
        console.error('Ошибка использования способности:', error);
        res.status(500).json({ success: false, error: 'Ошибка использования способности' });
    }
});

// API: Обновление истории персонажа (админ)
app.post('/api/player/:id/history', async (req, res) => {
    try {
        const { id } = req.params;
        const { history } = req.body;
        
        const playerIndex = playersData.players.findIndex(p => p.id === id);
        if (playerIndex === -1) {
            return res.status(404).json({ success: false, error: 'Игрок не найден' });
        }
        
        playersData.players[playerIndex].history = history || '';
        playersData.players[playerIndex].lastUpdated = new Date().toISOString();
        
        await saveData();
        
        addLog(`Админ изменил историю персонажа ${playersData.players[playerIndex].name}`, 'admin');
        io.emit('playersUpdate', playersData.players);
        
        res.json({ success: true, player: playersData.players[playerIndex] });
        
    } catch (error) {
        console.error('Ошибка обновления истории:', error);
        res.status(500).json({ success: false, error: 'Ошибка обновления истории' });
    }
});

// API: Принудительное отключение игрока
app.post('/api/player/:id/disconnect', async (req, res) => {
    const { id } = req.params;
    
    const playerIndex = playersData.players.findIndex(p => p.id === id);
    if (playerIndex !== -1) {
        const player = playersData.players[playerIndex];
        
        if (player.sessionId) {
            // Отключаем сокет
            const socket = io.sockets.sockets.get(player.sessionId);
            if (socket) {
                socket.disconnect();
            }
            
            // Очищаем sessionId
            player.sessionId = null;
            player.lastUpdated = new Date().toISOString();
            
            await saveData();
            
            addLog(`Админ отключил игрока ${player.name}`, 'admin');
            io.emit('playersUpdate', playersData.players);
            res.json({ success: true });
        } else {
            res.status(400).json({ success: false, error: 'Игрок не в сети' });
        }
    } else {
        res.status(404).json({ success: false, error: 'Игрок не найден' });
    }
});

// API: Редактирование врага
app.get('/api/enemy/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemy = playersData.enemies.find(e => e.id === id);
        if (enemy) {
            res.json({ success: true, enemy });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка получения данных врага:', error);
        res.status(500).json({ success: false, error: 'Ошибка сервера' });
    }
});

// API: Обновление врага
app.post('/api/enemy/:id/update', async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        if (!playersData.enemies) playersData.enemies = [];
        
        const enemyIndex = playersData.enemies.findIndex(e => e.id === id);
        if (enemyIndex !== -1) {
            const enemy = playersData.enemies[enemyIndex];
            
            // Обновляем только разрешенные поля
            if (updates.name !== undefined) {
                playersData.enemies[enemyIndex].name = updates.name;
            }
            
            if (updates.hp !== undefined) {
                let newHP = parseInt(updates.hp);
                if (isNaN(newHP)) newHP = enemy.hp;
                playersData.enemies[enemyIndex].hp = Math.max(0, Math.min(newHP, enemy.maxHp));
            }
            
            if (updates.maxHp !== undefined) {
                let newMaxHP = parseInt(updates.maxHp);
                if (isNaN(newMaxHP)) newMaxHP = enemy.maxHp;
                playersData.enemies[enemyIndex].maxHp = Math.max(1, newMaxHP);
            }
            
            if (updates.armor !== undefined) {
                let newArmor = parseInt(updates.armor);
                if (isNaN(newArmor)) newArmor = enemy.armor;
                playersData.enemies[enemyIndex].armor = Math.max(0, newArmor);
            }
            
            if (updates.stats) {
                Object.keys(updates.stats).forEach(stat => {
                    if (playersData.enemies[enemyIndex].stats.hasOwnProperty(stat)) {
                        let value = parseInt(updates.stats[stat]);
                        if (isNaN(value)) value = playersData.enemies[enemyIndex].stats[stat];
                        playersData.enemies[enemyIndex].stats[stat] = Math.max(1, Math.min(30, value));
                    }
                });
            }
            
            if (updates.description !== undefined) {
                playersData.enemies[enemyIndex].description = updates.description;
            }
            
            playersData.enemies[enemyIndex].lastUpdated = new Date().toISOString();
            
            await saveData();
            
            addLog(`Админ обновил данные врага ${playersData.enemies[enemyIndex].name}`, 'admin');
            io.emit('enemiesUpdate', playersData.enemies);
            res.json({ success: true, enemy: playersData.enemies[enemyIndex] });
        } else {
            res.status(404).json({ success: false, error: 'Враг не найден' });
        }
    } catch (error) {
        console.error('Ошибка обновления врага:', error);
        res.status(500).json({ success: false, error: 'Ошибка обновления врага' });
    }
});

const quickReconnects = new Set();

// WebSocket соединение
io.on('connection', (socket) => {
    console.log('Новое подключение:', socket.id);

    // Проверяем, с какой страницы пришло подключение
    socket.on('pageInfo', (page) => {
        socket.page = page; // Сохраняем информацию о странице
        console.log(`Клиент ${socket.id} подключился со страницы: ${page}`);
    });
    
    // Событие: игрок авторизовался (только с игровой страницы)
    socket.on('playerAuth', (playerId) => {
        if (socket.page !== 'game') return; // Проверка страницы
        const player = playersData.players.find(p => p.id === playerId);
        if (player) {
            // Проверяем, было ли это быстрое переподключение
            const isQuickReconnect = quickReconnects.has(playerId);
            
            // Убираем из множества быстрых переподключений
            quickReconnects.delete(playerId);
            
            // Сохраняем старое sessionId для проверки
            const oldSessionId = player.sessionId;
            
            // Обновляем sessionId
            player.sessionId = socket.id;
            
            console.log(`Игрок ${player.name} подключен с игровой страницы (${socket.id}), старый session: ${oldSessionId || 'нет'}`);
            
            // Логируем вход только если это не быстрое переподключение
            if (!isQuickReconnect) {
                addLog(`Игрок ${player.name} вошел в игру`, 'player');
            } else {
                console.log(`Игрок ${player.name} быстро переподключился, лог не добавляем`);
            }
            
            // Отправляем обновление всем
            io.emit('playersUpdate', playersData.players);
            io.emit('logsUpdate', playersData.logs);
        }
    });

    // Событие: админ авторизовался (только с админской страницы)
    socket.on('adminAuth', () => {
        if (socket.page !== 'admin') return; // Проверка страницы
        socket.isAdmin = true;
        console.log('Админ подключился:', socket.id);
    });
    
    socket.on('disconnect', () => {
        console.log('Отключение:', socket.id, 'Page:', socket.page);
        
        // 👇 ОБРАБАТЫВАЕМ ТОЛЬКО ИГРОКОВ И АДМИНОВ
        if (socket.playerId && socket.page === 'game') {
            const player = players.find(p => p.id === socket.playerId);
            if (player) {
                player.sessionId = null;
                saveData();
                io.emit('playersUpdate', players);
                addLog(`Игрок ${player.name} отключился`, 'system');
                console.log(`Игрок ${player.name} отключился`);
            }
        }
        
        if (socket.isAdmin && socket.page === 'admin') {
            console.log('Админ отключился');
        }
    });
});

// Запуск сервера
async function startServer() {
    await initData();
    
    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
        console.log(`Сервер запущен на http://localhost:${PORT}`);
        console.log(`Панель админа: http://localhost:${PORT}/admin`);
    });
}

startServer();