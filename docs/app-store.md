# Карточка Pomo в App Store

Тексты карточки на английском, потому что само приложение пока только на английском. Основной язык в App Store Connect: English (U.S.).

## Основное

**Name** (до 30 символов)

```
Pomo: Focus Timer & Friends
```

Запасные варианты, если имя занято: `Pomo Focus: Timer & Friends`, `Pomo Cowork: Focus Together`.

**Subtitle** (до 30)

```
Work and study side by side
```

**Promotional text** (до 170, можно менять без проверки)

```
Start a timer, see who else is focusing right now, and invite a friend to work alongside you. Quiet company for work and study.
```

**Keywords** (до 100, через запятую без пробелов; слова из имени и подзаголовка не повторяются)

```
pomodoro,productivity,break,streak,tasks,cowork,deep,session,concentration,together,routine,goals
```

**Description** (до 4000)

```
Focus is easier with company.

Pomo is a calm focus timer you share with other people. Start a session, see who else is working right now, or invite a friend and go through focus and breaks together.

A TIMER THAT STAYS OUT OF THE WAY
• Focus, short break and long break, with durations you choose
• Live Activity on the Lock Screen and in the Dynamic Island
• A notification when time is up
• 15 start and end sounds, from a soft chime to a bronze bell
• Optional automatic start of the next session

FOCUS TOGETHER
• See who is focusing at this moment
• Add friends and invite them to a shared session with planned breaks
• Ask to join a friend's running timer
• Say hello in the community chat
• Prefer to work alone? Focus privately and nobody sees your sessions

KEEP TRACK
• Organize work into projects and tasks
• See your week, your streak and your activity over the year
• Gain experience with focus time and move up the ranks

MAKE IT YOURS
• Backgrounds from a quiet garden to misty lakes
• Several clock faces and progress styles
• Light and dark appearance

Start right away, no account needed. A free account adds friends, shared sessions and chat, and keeps your timer, projects and statistics in sync with pomo-co.work.

You can report messages and people, block anyone, and delete your account in the app.

The timer also works offline. Chat, friends and sync need an internet connection.

Terms: https://www.pomo-co.work/terms
Privacy: https://www.pomo-co.work/privacy
```

Pro в описании не упоминается намеренно: в версии 1.0 его функций нет ни у кого, даже у тех, кто купил Pro на сайте. Статистика за неделю, месяц и год в приложении бесплатна для всех.

| Поле | Значение |
| --- | --- |
| Primary category | Productivity |
| Secondary category | Social Networking |
| Price | Free |
| Bundle ID | `work.pomo-co.app` |
| Version | 1.0 |
| Marketing URL | https://www.pomo-co.work |
| Support URL | https://www.pomo-co.work/support |
| Privacy Policy URL | https://www.pomo-co.work/privacy |
| Copyright | `2026 Dmytro Khutornyi` |

## App Privacy

**Do you or your third-party partners collect data from this app?** Yes.

| Тип данных в App Store Connect | Что это в Pomo | Purpose | Linked to user | Tracking |
| --- | --- | --- | --- | --- |
| Contact Info → Email Address | адрес для входа | App Functionality | Yes | No |
| Identifiers → User ID | имя пользователя, ID аккаунта и ID из Sign in with Apple | App Functionality | Yes | No |
| User Content → Photos or Videos | аватар, если его загрузили | App Functionality | Yes | No |
| User Content → Other User Content | сообщения чата, «о себе», проекты и задачи, жалобы | App Functionality | Yes | No |
| Usage Data → Product Interaction | сессии фокуса, серии, время последнего визита | App Functionality | Yes | No |
| Location → Coarse Location | страна, определённая по IP | Analytics | Yes | No |

Остальные типы не отмечать. Платёжные данные приложение не собирает, рекламы, сторонних SDK и трекинга между приложениями в нём нет.

Ответы совпадают с `ios/PomoCowork/Resources/PrivacyInfo.xcprivacy`. Если меняется одно, нужно менять и другое.

## Возрастной рейтинг

Рейтинг App Store Connect посчитает сам. В анкете важно ответить «да» на вопросы о пользовательском контенте и об общении между пользователями (чат, друзья). Рекламы, покупок, азартных игр, медицинских советов и свободного доступа в интернет нет.

## App Review Information

Нужны контактные имя, телефон, email и тестовый аккаунт. Он нужен и при гостевом режиме: чат, друзья, жалобы и удаление аккаунта доступны только после входа. Аккаунт заведите по email с паролем, не через Apple или Google. Телефон, логин и пароль впишите прямо в App Store Connect, в этот файл их не добавляйте.

**Notes**

```
Pomo is a native SwiftUI focus timer with shared sessions. The timer, projects and statistics work without registration. Friends, shared sessions, writing in chat, reporting and blocking need an account: please log in with the demo account provided above (Profile > Log in or sign up).

User-generated content (guideline 1.2):
• Chat tab: touch and hold a message from another person to report it or block its author.
• A person's profile: the menu in the top right corner has Report and Block.
• Profile > Blocked people lists and unblocks people.
• The server rejects messages that contain slurs or calls to self-harm.
• Reports go to our moderation inbox. Terms are linked at sign-up and in Profile.

Account deletion (guideline 5.1.1): Profile > Delete account. It takes effect immediately after the password is entered, or after a new Apple or Google sign-in for accounts created that way. Access granted with Sign in with Apple is revoked.

There are no purchases in the app, and it does not unlock any paid features.
```

Перед отправкой: в чате должно быть хотя бы одно сообщение от другого человека, иначе ревьюеру нечего проверять. Тестовый аккаунт должен быть без Pro.

## Sign in with Apple

Нужен по правилу 4.8, потому что в приложении есть вход через Google. Настройка в Apple Developer → Certificates, Identifiers & Profiles:

1. Identifiers: у App ID `work.pomo-co.app` включить Sign in with Apple (как primary App ID).
2. Keys: создать ключ с Sign in with Apple для этого App ID и скачать `.p8`. Скачать его можно только один раз.
3. Добавить на сервер переменные окружения. В репозиторий ключ не класть.

| Переменная | Значение |
| --- | --- |
| `APPLE_TEAM_ID` | Team ID, 10 символов, раздел Membership |
| `APPLE_KEY_ID` | Key ID созданного ключа, 10 символов |
| `APPLE_PRIVATE_KEY` | всё содержимое файла `.p8`; переносы строк можно записать как `\n` |

До выкладки сайта применить миграцию `20261224210000_apple_identities`: без неё не работают вход через Apple и удаление любого аккаунта.

## Скриншоты

Готовы, загружаются вручную. Обязателен набор для iPhone 6,9″, например 1320 × 2868; остальные размеры Apple масштабирует сама.

Имена и аватары на скриншотах должны быть вымышленными, а стилей Pro в кадре быть не должно.

## Header и Search Results

Необязательные картинки для iOS и iPadOS 27 и новее, лежат в `docs/app-store/`:

- `header.png`, 3840 × 1646: вкладка Header;
- `search-results.png`, 3840 × 2560: вкладка Search Results. В поиске она показывается вместо скриншотов.

Рисуются в `art.html`, пересобираются командой `docs/app-store/render.sh` (нужен Google Chrome).
