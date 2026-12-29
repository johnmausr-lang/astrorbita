# Установка «Пути к миллиону» на сервер

Игра рассчитана на небольшую компанию. Нужен сервер Linux с Docker Engine и Docker Compose v2 либо с Node.js 24. Статический хостинг не подойдёт. Для одной игры запускайте один экземпляр Node.js. Участники подключаются к одному адресу по HTTPS, а ведущий отправляет ссылку комнаты или код.

## Вариант 1. Свободный VPS с доменом

1. Направьте A-запись домена на адрес сервера. Если настроена запись AAAA, проверьте доступность и по IPv6. Разрешите входящие TCP-подключения на 80 и 443. Оба порта должны быть свободны. Порт 3000 оставьте закрытым извне.
2. Загрузите архив и распакуйте в отдельный каталог. Команды ниже выполняются от пользователя с доступом к Docker.

```bash
mkdir ~/million
unzip million-vps.zip -d ~/million
cd ~/million
cp .env.example .env
chmod 600 .env
nano .env
```

3. Впишите свой домен в DOMAIN, например `DOMAIN=quiz.example.org`, без протокола и пути. Пароли в архив не включены. Без почтовых настроек доступен вход гостей. Для игры в закрытом кругу ограничьте доступ к сайту на уровне своего сервера или VPN. Секретность кода комнаты сама по себе не закрывает сайт.
4. Запустите игру и Caddy. При первом запуске потребуется загрузить базовые образы Node.js и Caddy. Библиотеки игры уже включены в runtime.tar.gz.

```bash
docker compose --profile https config --quiet
docker compose --profile https up -d --build
docker compose --profile https ps
curl -fsS http://127.0.0.1:3000/healthz
```

Ожидаемый ответ — `{"ok":true,"questions":30}`. Caddy дождётся готовности игры, получит сертификат и передаст запросы Socket.IO. Откройте https://ВАШ-ДОМЕН/ и проверьте вход с двух устройств. Если сайт недоступен, проверьте DNS, порты и журнал командой `docker compose --profile https logs --tail=80`.

## Вариант 2. Сервер с существующим прокси

Выполните `docker compose up -d --build game` без профиля https. Укажите в существующем прокси адрес `http://127.0.0.1:3000`, включите WebSocket и таймаут чтения от 75 секунд. Если порт занят, измените GAME_PORT в .env и адрес прокси. Размещайте игру в корне отдельного домена. Пример для блока server в Nginx с уже настроенным HTTPS

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 90s;
}
```

## Вариант 3. Без Docker

В чистой папке проекта под Linux распакуйте зависимости командой `tar -xzf runtime.tar.gz` или установите их через `npm ci --omit=dev --ignore-scripts`. Создайте .env из примера и добавьте HOST=127.0.0.1, PORT=3000 и DB=/абсолютный/путь/scores.db. Каталог для БД должен существовать и быть доступен для записи. Запускайте `node --env-file=.env server.js` из папки проекта под обычным пользователем. Настройте автоматический перезапуск процесса средствами хостинга и HTTPS по инструкции для прокси выше.

## Почта и данные

Для одноразовых кодов укажите SMTP_URL и MAIL_FROM в .env. Пример SMTP_URL — `smtps://LOGIN:PASSWORD@smtp.example.org:465`. Специальные символы в логине и пароле кодируйте для URL. Укажите подтверждённый адрес отправителя. При наличии SMTP по умолчанию нужен вход по почте. Для одновременного доступа гостей задайте GUESTS=1. После изменения настроек повторите команду запуска.

База на новом сервере изначально пустая. В Docker она находится в постоянном томе game_data, внутри контейнера по пути /data/scores.db. Сохраняйте имя каталога проекта и имя Compose-проекта при обновлениях. Не удаляйте том с базой. После обновления до этой версии новые комнаты восстанавливаются из базы в течение суток с момента последнего действия. После перезапуска таймер ждёт команды ведущего.

Резервная копия работающей базы для Docker

```bash
umask 077
docker compose exec -T game node -e "const {DatabaseSync,backup}=require('node:sqlite');backup(new DatabaseSync('/data/scores.db'),'/tmp/scores-copy.db').then(()=>process.stdout.write(require('fs').readFileSync('/tmp/scores-copy.db')))" > "scores-$(date +%Y%m%d-%H%M%S).db"
```

Проверяйте копии и храните их вне каталога сайта. Перед обновлением сделайте копию, распакуйте новую версию поверх старой, сохраните .env и повторите команду запуска с тем же профилем. После изменения зависимостей пересоберите runtime.tar.gz из чистого каталога с package.json и package-lock.json командами `npm ci --omit=dev --ignore-scripts` и `tar -czf runtime.tar.gz node_modules`.

