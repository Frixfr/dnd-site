// const socket = io();

// Глобальные переменные для процесса входа
let currentLoginData = null;

// Форма входа игрока
document.getElementById('playerLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const playerName = document.getElementById('playerName').value.trim();
    const gender = document.querySelector('input[name="gender"]:checked').value;
    
    if (!playerName) {
        alert('Введите имя игрока');
        return;
    }
    
    // Сохраняем данные для возможного использования
    currentLoginData = { name: playerName, gender };
    
    try {
        const response = await fetch('/api/player/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: playerName, gender })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Прямой вход в существующую карточку
            handleDirectLogin(data.player);
        } else if (data.needsSelection) {
            // Нужно выбрать карточку
            showCharacterSelection(data.availablePlayers, data.message);
        } else {
            // Ошибка
            alert(data.error || 'Ошибка входа');
        }
    } catch (error) {
        console.error('Ошибка входа:', error);
        alert('Ошибка соединения с сервером');
    }
});

// Прямой вход в существующую карточку
function handleDirectLogin(playerData) {
    // Сохраняем данные игрока
    localStorage.setItem('playerId', playerData.id);
    localStorage.setItem('playerName', playerData.name);
    localStorage.setItem('playerGender', playerData.gender);
    
    // Переход на игровую страницу
    window.location.href = '/game';
}

// Показ выбора карточек
function showCharacterSelection(availablePlayers, message) {
    const modal = document.getElementById('selectionModal');
    const messageDiv = document.getElementById('selectionMessage');
    const grid = document.getElementById('charactersGrid');
    
    // Проверяем, есть ли доступные карточки
    if (!availablePlayers || availablePlayers.length === 0) {
        messageDiv.innerHTML = `
            <div style="color: #f87171; text-align: center;">
                <h3>😔 Нет доступных карточек</h3>
                <p>Все карточки заняты. Обратитесь к Мастеру для создания новой карточки.</p>
            </div>
        `;
        grid.innerHTML = '';
    } else {
        // Показываем сообщение
        messageDiv.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
                <div style="font-size: 24px;">🎯</div>
                <div>
                    <strong>${message}</strong><br>
                    <small>Выберите одну из свободных карточек:</small>
                </div>
            </div>
        `;
        
        // Очищаем и заполняем сетку
        grid.innerHTML = '';
        
        availablePlayers.forEach(character => {
            const hpPercent = (character.hp / character.maxHp) * 100;
            const hpColor = hpPercent > 60 ? '#4CAF50' : hpPercent > 30 ? '#FF9800' : '#F44336';
            
            const card = document.createElement('div');
            card.className = 'character-card';
            card.style.cssText = `
                background: #374151;
                border-radius: 10px;
                padding: 20px;
                cursor: pointer;
                transition: transform 0.3s, border-color 0.3s;
                border: 2px solid transparent;
            `;
            
            card.innerHTML = `
                <div style="display: flex; align-items: center; margin-bottom: 15px;">
                    <div style="width: 60px; height: 60px; border-radius: 50%; 
                         background-color: ${character.avatarColor || (character.gender === 'male' ? '#4cc9f0' : '#f72585')}; 
                         display: flex; align-items: center; justify-content: center; 
                         font-weight: bold; font-size: 24px; color: white; margin-right: 15px;">
                        ${character.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h3 style="margin: 0; color: white; font-size: 18px;">${character.name}</h3>
                        <div style="color: #a0aec0; font-size: 14px; margin-top: 5px;">
                            ${character.gender === 'male' ? '♂ Мужской' : '♀ Женский'}
                        </div>
                    </div>
                </div>
                
                <div style="margin-bottom: 15px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <span style="color: #cbd5e0;">❤️ Здоровье:</span>
                        <span style="color: white; font-weight: bold;">${character.hp}/${character.maxHp}</span>
                    </div>
                    <div style="height: 8px; background: #4a5568; border-radius: 4px; overflow: hidden;">
                        <div style="width: ${hpPercent}%; height: 100%; background-color: ${hpColor};"></div>
                    </div>
                </div>
                
                <div style="margin-bottom: 15px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <span style="color: #cbd5e0;">🛡️ Броня:</span>
                        <span style="color: white; font-weight: bold;">${character.armor}</span>
                    </div>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <div style="color: #cbd5e0; font-size: 12px; margin-bottom: 5px;">Характеристики:</div>
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
                        <div style="text-align: center;">
                            <div style="color: #f87171; font-size: 11px; font-weight: bold;">STR</div>
                            <div style="color: white; font-weight: bold;">${character.stats.str}</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="color: #60a5fa; font-size: 11px; font-weight: bold;">DEX</div>
                            <div style="color: white; font-weight: bold;">${character.stats.dex}</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="color: #34d399; font-size: 11px; font-weight: bold;">CON</div>
                            <div style="color: white; font-weight: bold;">${character.stats.con}</div>
                        </div>
                    </div>
                </div>
                
                <button class="select-character-btn" 
                        style="width: 100%; padding: 12px; 
                               background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); 
                               color: white; border: none; border-radius: 8px; 
                               cursor: pointer; font-weight: bold; font-size: 16px;
                               transition: transform 0.2s;">
                    Выбрать эту карточку
                </button>
            `;
            
            // Добавляем обработчики
            card.addEventListener('mouseenter', () => {
                card.style.transform = 'translateY(-5px)';
                card.style.borderColor = '#4cc9f0';
            });
            
            card.addEventListener('mouseleave', () => {
                card.style.transform = 'translateY(0)';
                card.style.borderColor = 'transparent';
            });
            
            const selectBtn = card.querySelector('.select-character-btn');
            selectBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCharacter(character.id);
            });
            
            grid.appendChild(card);
        });
    }
    
    // Показываем модальное окно
    modal.classList.add('active');
    document.body.style.overflow = 'hidden'; // Блокируем прокрутку страницы
}

// Выбор карточки
async function selectCharacter(characterId) {
    if (!currentLoginData) {
        alert('Ошибка: данные входа не найдены');
        return;
    }
    
    try {
        const response = await fetch('/api/player/select', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                characterId, 
                name: currentLoginData.name, 
                gender: currentLoginData.gender 
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Скрываем модальное окно
            document.getElementById('selectionModal').style.display = 'none';
            
            // Входим в выбранную карточку
            handleDirectLogin(data.player);
        } else {
            alert('Ошибка выбора карточки: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка выбора карточки:', error);
        alert('Ошибка соединения с сервером');
    }
}

// Закрытие модального окна
document.getElementById('closeSelection').addEventListener('click', () => {
    const modal = document.getElementById('selectionModal');
    modal.classList.remove('active');
    document.body.style.overflow = ''; // Разблокируем прокрутку
    currentLoginData = null;
});

document.getElementById('cancelSelection').addEventListener('click', () => {
    const modal = document.getElementById('selectionModal');
    modal.classList.remove('active');
    document.body.style.overflow = ''; // Разблокируем прокрутку
    currentLoginData = null;
});

// Закрытие при клике на фон
document.getElementById('selectionModal').addEventListener('click', (e) => {
    if (e.target.id === 'selectionModal') {
        e.target.classList.remove('active');
        document.body.style.overflow = '';
        currentLoginData = null;
    }
});

// Форма входа админа
document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const password = document.getElementById('adminPassword').value;
    
    try {
        const response = await fetch('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        
        const data = await response.json();
        
        if (data.success) {
            localStorage.setItem('isAdmin', 'true');
            socket.emit('adminAuth');
            window.location.href = '/admin';
        } else {
            alert('Неверный пароль');
        }
    } catch (error) {
        console.error('Ошибка входа админа:', error);
        alert('Ошибка соединения с сервером');
    }
});

// Проверяем, не авторизован ли пользователь
window.addEventListener('DOMContentLoaded', () => {
    const playerId = localStorage.getItem('playerId');
    const playerName = localStorage.getItem('playerName');
    
    if (playerId && playerName) {
        document.getElementById('currentUserInfo').style.display = 'block';
        document.getElementById('loggedInUser').textContent = playerName;
        
        // Заполняем форму сохраненными данными
        document.getElementById('playerName').value = playerName;
        
        const savedGender = localStorage.getItem('playerGender');
        if (savedGender) {
            const genderRadio = document.querySelector(`input[name="gender"][value="${savedGender}"]`);
            if (genderRadio) {
                genderRadio.checked = true;
            }
        }
    }
    
    // Заполняем поле имени из URL параметра (если есть)
    const urlParams = new URLSearchParams(window.location.search);
    const suggestedName = urlParams.get('name');
    if (suggestedName && !document.getElementById('playerName').value) {
        document.getElementById('playerName').value = suggestedName;
    }
});

// Функция выхода
window.logout = function() {
    localStorage.removeItem('playerId');
    localStorage.removeItem('playerName');
    localStorage.removeItem('playerGender');
    localStorage.removeItem('isAdmin');
    window.location.href = '/';
};