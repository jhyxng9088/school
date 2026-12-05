import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './timetable.css'
import './motion.css'
import './stage3.css'
import './todo.css'
import {
  PERIODS,
  WEEKDAYS,
  dateFromKey,
  dateKey,
  getDayForDate,
  getNextSchoolDate,
  getPeriodVisualState,
  getPeriodsForDay,
  getScheduleForDate,
  getSchoolState,
  getTimetableWeekAnchor,
  getWeekDates,
  pruneExpiredOverrides,
  timeToMinutes,
} from './timetable'
import {
  MealPage as Stage3MealPage,
  MealPreview as Stage3MealPreview,
  useSchoolData,
} from './stage3'
import { TodoHomePreview, TodoPage, useTodos } from './todo'
import { prepareClientDataGeneration, readStudentProfile, saveStudentProfile, useClassPresence, useSharedTimetable } from './school-sync'
import { SharedAcademicPage, SharedAcademicPreview } from './academic-shared'
import './academic-expiry-cleanup.js'
import { UnifiedBottomSheet } from './unified-sheet.jsx'
import { OfflineToast, useNetworkGuard } from './network-guard'
import { activityKey, activityLabel, recordClassActivities, useClassActivity, useSharedAcademic } from './class-activity'
import { SchoolAISheet } from './dayport-ai-sheet.jsx'
import { DayportAIOrb } from './dayport-ai-orb.jsx'
import { DayportIcon } from './dayport-icon.jsx'
import { buildSchoolAIContext } from './dayport-ai-core.js'
import { parseReminderWithAI } from './firebase-ai.js'
import { createPendingReminderSummary, withAttachmentManifest } from './reminder-summary.jsx'
import {
  claimSchoolAIReminderSource,
  completeSchoolAIReminderSource,
  releaseSchoolAIReminderSource,
} from './dayport-reminder-source.js'
import { openClassRoster } from './class-roster-ui-v2.js'
import { PreviewHomeSignals } from './preview-home-signals.jsx'
import { useHomeMealPriority } from './home-meal-priority.js'
import { ThemeSettingsIsland } from './theme-settings-entry.jsx'
import { installThemePreferenceSync } from './theme-sync.js'
import { StudentSetup } from './student-setup.jsx'
import { nextOpenSchoolDate, schoolClosureForDate } from './school-day-status.js'
import { isLocalDesignPreview } from './pwa-design-preview.js'

const INSTALL_DONE_KEY = 'school.installGuideDone'
const USER_NAME_KEY = 'school.userName'
const MOBILE_BROWSER_COMPAT = /iPhone|iPod|Android|SamsungBrowser/i.test(navigator.userAgent)
const SAMSUNG_BROWSER = /SamsungBrowser/i.test(navigator.userAgent)
const IPAD_BROWSER_COMPAT = /\biPad\b/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
if (MOBILE_BROWSER_COMPAT) document.documentElement.classList.add('school-mobile-compat')
if (IPAD_BROWSER_COMPAT) document.documentElement.classList.add('school-ipad')
if (SAMSUNG_BROWSER) document.documentElement.classList.add('school-samsung')


if (!window.__schoolPinchZoomBlocked) {
  window.__schoolPinchZoomBlocked = true
  const preventGestureZoom = (event) => event.preventDefault()
  const preventMultiTouchZoom = (event) => {
    if (event.touches?.length > 1) event.preventDefault()
  }
  document.addEventListener('gesturestart', preventGestureZoom, { passive: false })
  document.addEventListener('gesturechange', preventGestureZoom, { passive: false })
  document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false })
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
}

function getBrowser() {
  const ua = navigator.userAgent
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/i.test(ua)) return 'safari'
  return 'other'
}

function nativeDateDisplay(value) {
  const [year, month, day] = String(value || '').split('-').map(Number)
  if (!year || !month || !day) return ''
  return `${month}/${day}/${String(year).slice(-2)}`
}

function Icon({ type, size = 22 }) {
  return <DayportIcon name={type} size={size} />
}

function InstallGuide({ onDone, standalone }) {
  const browser = getBrowser()
  const ua = navigator.userAgent
  const appleTouchDevice = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  const androidDevice = /Android/i.test(ua)
  const desktop = !appleTouchDevice && !androidDevice

  const guide = desktop
    ? browser === 'safari'
      ? {
          title: 'S-Hub를 웹 앱으로 추가해줘',
          steps: [
            'Safari 메뉴에서 ‘파일’을 열어.',
            '‘Dock에 추가’를 선택해 S-Hub를 설치해.',
            '설치된 S-Hub 앱을 다시 열어.',
          ],
        }
      : {
          title: 'S-Hub를 앱으로 설치해줘',
          steps: [
            '주소창의 설치 아이콘 또는 브라우저 메뉴를 열어.',
            '‘앱 설치’ 또는 ‘S-Hub 설치’를 선택해.',
            '설치된 S-Hub 앱을 다시 열어.',
          ],
        }
    : browser === 'safari'
      ? {
          title: 'Safari에서 홈 화면에 추가해줘',
          steps: [
            '더 보기(…)에서 ‘공유’를 눌러.',
            '‘홈 화면에 추가’를 선택해.',
            '‘웹 앱으로 열기’를 켜고 ‘추가’를 눌러.',
          ],
        }
      : browser === 'samsung'
        ? {
            title: 'Samsung Internet에서 설치해줘',
            steps: [
              '주소창의 + 또는 설치 아이콘을 눌러.',
              '없으면 메뉴에서 ‘홈 화면에 추가’를 선택해.',
              '설치된 S-Hub 앱을 다시 열어.',
            ],
          }
        : {
            title: 'S-Hub를 홈 화면에 추가해줘',
            steps: [
              '브라우저 메뉴 또는 설치 아이콘을 열어.',
              '‘홈 화면에 추가’ 또는 ‘앱 설치’를 선택해.',
              '설치된 S-Hub 앱을 다시 열어.',
            ],
          }

  return (
    <main className="onboarding-page">
      <section className="onboarding-card">
        <div className="app-mark" aria-hidden="true">S</div>
        <p className="eyebrow">School</p>
        <h1>{guide.title}</h1>
        <ol className="install-steps">
          {guide.steps.map((step, index) => (
            <li key={step}>
              <span>{index + 1}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
        <button className="primary-button" onClick={onDone} disabled={!standalone}>홈 화면에 추가했어</button>
      </section>
    </main>
  )
}

const tabs = [
  { id: 'home', label: '홈' },
  { id: 'todo', label: '리마인더' },
  { id: 'timetable', label: '시간표' },
  { id: 'meal', label: '급식' },
  { id: 'academic', label: '학사일정' },
]

function useNow() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000)
    const syncNow = () => {
      if (!document.hidden) setNow(new Date())
    }

    document.addEventListener('visibilitychange', syncNow)
    window.addEventListener('focus', syncNow)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', syncNow)
      window.removeEventListener('focus', syncNow)
    }
  }, [])

  return now
}

function subjectName(period) {
  return period?.subject?.trim() || '과목 미설정'
}

function minutesUntil(now, targetTime) {
  if (!targetTime) return null
  const [hour, minute] = targetTime.split(':').map(Number)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null
  const target = new Date(now)
  target.setHours(hour, minute, 0, 0)
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 60000))
}

function remainingLabel(now, targetTime) {
  const minutes = minutesUntil(now, targetTime)
  if (minutes === null) return ''
  return minutes <= 0 ? '곧' : `${minutes}분 남음`
}

function SectionTitle({ children, aside }) {
  return (
    <div className="section-heading">
      <h2>{children}</h2>
      {aside ? <span>{aside}</span> : null}
    </div>
  )
}

function CurrentClassPreview({ schoolState, now, onNavigate }) {
  let label = '현재 수업'
  let title = '시간표 설정 전'
  let description = '시간표를 설정하면 지금 수업과 다음 수업이 여기에 표시돼.'
  let nextLabel = '다음 수업'
  let nextValue = '—'

  if (schoolState.kind === 'off') {
    label = schoolState.closure ? '휴업일' : '오늘'
    title = schoolState.closure?.label || '수업 없는 날'
    description = schoolState.closure
      ? `${schoolState.closure.dayOffType || '휴업일'} · 기본 시간표는 그대로 유지됩니다.`
      : '오늘은 정규 수업이 없어.'
  } else if (schoolState.kind === 'before') {
    label = '수업 전'
    title = subjectName(schoolState.next)
    description = `${schoolState.next.number}교시 · ${schoolState.next.start} 시작 · ${remainingLabel(now, schoolState.next.start)}`
    nextLabel = '첫 수업'
    nextValue = `${schoolState.next.number}교시 · ${subjectName(schoolState.next)}`
  } else if (schoolState.kind === 'class') {
    label = `${schoolState.current.number}교시 · 진행 중`
    title = subjectName(schoolState.current)
    description = `${schoolState.current.start}–${schoolState.current.end} · ${remainingLabel(now, schoolState.current.end)}`
    nextValue = schoolState.next
      ? `${schoolState.next.number}교시 · ${subjectName(schoolState.next)}`
      : '오늘 마지막 수업'
  } else if (schoolState.kind === 'break') {
    label = '쉬는 시간'
    title = schoolState.next ? `다음 · ${subjectName(schoolState.next)}` : '수업 종료'
    description = schoolState.next
      ? `${schoolState.next.number}교시 · ${schoolState.next.start} 시작 · ${remainingLabel(now, schoolState.next.start)}`
      : '오늘 수업이 모두 끝났어.'
    nextValue = schoolState.next
      ? `${schoolState.next.number}교시 · ${subjectName(schoolState.next)}`
      : '—'
  } else if (schoolState.kind === 'lunch') {
    label = '점심시간'
    title = '점심시간'
    description = `14:00까지 · ${remainingLabel(now, '14:00')}`
    nextValue = schoolState.next
      ? `${schoolState.next.number}교시 · ${subjectName(schoolState.next)}`
      : '—'
  } else if (schoolState.kind === 'done') {
    label = '수업 종료'
    title = '오늘 수업 끝'
    description = schoolState.last
      ? `${schoolState.last.number}교시 · ${subjectName(schoolState.last)}까지 완료`
      : '오늘 수업이 모두 끝났어.'
    nextLabel = '마지막 수업'
    nextValue = schoolState.last ? subjectName(schoolState.last) : '—'
  }

  return (
    <section className="current-class-card" data-home-nav-ready="true">
      <button
        type="button"
        className="home-detail-card-action"
        aria-label="시간표 열기"
        onClick={() => onNavigate?.('timetable')}
      />
      <div className="current-class-icon"><Icon type="clock" size={20} /></div>
      <div className="current-class-copy">
        <p className="current-class-label">{label}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="next-class-row">
        <span>{nextLabel}</span>
        <strong>{nextValue}</strong>
      </div>
    </section>
  )
}

function TimetablePreview({ schedule, now, configured, title = '오늘 시간표', futureDay = false, closure = null, onNavigate }) {
  if (!schedule.length) {
    return (
      <section className="home-section home-timetable-preview" data-home-nav-ready="true">
        <button
          type="button"
          className="home-detail-card-action"
          aria-label="시간표 열기"
          onClick={() => onNavigate?.('timetable')}
        />
        <SectionTitle>{title}</SectionTitle>
        <div className="today-timetable-empty">{closure ? `${closure.label} · 휴업일` : futureDay ? '내일은 정규 수업이 없어.' : '오늘은 정규 수업이 없어.'}</div>
      </section>
    )
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const nextPeriod = futureDay
    ? schedule[0] || null
    : schedule.find((period) => timeToMinutes(period.start) > nowMinutes) || null

  return (
    <section className="home-section home-timetable-preview" data-home-nav-ready="true">
      <button
        type="button"
        className="home-detail-card-action"
        aria-label="시간표 열기"
        onClick={() => onNavigate?.('timetable')}
      />
      <SectionTitle>{title}</SectionTitle>
      <div
        className="period-strip"
        aria-label={`${title} 미리보기`}
        style={{ '--period-count': schedule.length }}
      >
        {schedule.map((period) => {
          const visualState = futureDay ? 'future' : getPeriodVisualState(now, period)
          const isNext = visualState !== 'current' && nextPeriod?.number === period.number
          return (
            <div
              className={`period-item is-${visualState} ${isNext ? 'is-next' : ''} ${period.isOverride ? 'is-override' : ''}`}
              key={period.number}
            >
              <span>{period.number}</span>
              <strong>{period.subject.trim() || '—'}</strong>
            </div>
          )
        })}
      </div>
      {!configured ? <p className="section-note">시간표 탭에서 기본 시간표를 입력해줘.</p> : null}
    </section>
  )
}

function Home({ profile, name, now, weeklySchedule, overrides, schoolData, todoData, presence, academicData, onOpenAI, onNavigate, launchSurfaceRef, onSignalsReadyChange }) {
  const { homeStackRef, mealPriority } = useHomeMealPriority(now)

  useLayoutEffect(() => {
    if (!launchSurfaceRef) return undefined
    const stack = homeStackRef.current
    launchSurfaceRef.current = stack
    return () => {
      if (launchSurfaceRef.current === stack) launchSurfaceRef.current = null
    }
  }, [homeStackRef, launchSurfaceRef])
  const today = new Intl.DateTimeFormat('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(now)
  const todaySchedule = getScheduleForDate(now, weeklySchedule, overrides)
  const todayClosure = schoolClosureForDate(
    now,
    schoolData?.academicEvents,
    todaySchedule,
    schoolData?.schoolClosures,
  )
  const baseSchoolState = getSchoolState(now, weeklySchedule, overrides)
  const schoolState = todayClosure
    ? { ...baseSchoolState, kind: 'off', schedule: [], current: null, next: null, closure: todayClosure }
    : baseSchoolState
  const showTomorrowTimetable = schoolState.kind === 'done'
  const timetablePreviewDate = showTomorrowTimetable
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0, 0)
    : now
  const timetablePreviewSchedule = showTomorrowTimetable
    ? getScheduleForDate(timetablePreviewDate, weeklySchedule, overrides)
    : schoolState.schedule
  const presenceReady = presence?.ready === true
  const showPresenceCount = presenceReady && (presence.online > 0 || presence.total > 0)

  return (
    <>
      <header className="home-topbar">
        <div>
          <p className="date-label">{today}</p>
          <div className="home-title-row">
            <h1>홈</h1>
            <button
              type="button"
              className={`class-presence-count is-roster-button ${showPresenceCount ? 'is-ready' : ''}`}
              aria-hidden={!showPresenceCount}
              aria-label={showPresenceCount
                ? (presence.total > 0
                    ? `현재 접속 ${presence.online}명, 반 인원 ${presence.total}명`
                    : `현재 접속 ${presence.online}명`)
                : undefined}
              onClick={(event) => openClassRoster({ keyboard: event.detail === 0 })}
            >
              {showPresenceCount ? (presence.total > 0 ? `${presence.online}/${presence.total}` : presence.online > 0 ? `${presence.online}명` : '') : ''}
            </button>
          </div>
        </div>
        <div className="home-top-actions">
          <span className="user-name">{name}</span>
          <ThemeSettingsIsland />
          <button className="home-ai-trigger" type="button" aria-label="S-Hub AI 열기" onClick={onOpenAI}>
            <DayportAIOrb size={27} />
          </button>
        </div>
      </header>


      <div ref={homeStackRef} className={`home-stack ${mealPriority ? 'is-meal-priority' : ''} ${schoolState.kind === 'off' ? 'is-school-off' : ''}`.trim()} data-home-lunch-ready="true">
        <CurrentClassPreview schoolState={schoolState} now={now} onNavigate={onNavigate} />
        <PreviewHomeSignals profile={profile} presence={presence} todos={todoData.todos} now={now} onNavigate={onNavigate} onLaunchReadyChange={onSignalsReadyChange} />
        <div className="home-detail-column home-detail-column-primary">
          <TodoHomePreview todos={todoData.todos} categories={todoData.categories} now={now} onNavigate={onNavigate} />
          {schoolState.kind !== 'off' ? (
            <TimetablePreview
              schedule={timetablePreviewSchedule}
              now={now}
              configured={schoolState.configured}
              title={showTomorrowTimetable ? '내일 시간표' : '오늘 시간표'}
              futureDay={showTomorrowTimetable}
              closure={showTomorrowTimetable ? null : todayClosure}
              onNavigate={onNavigate}
            />
          ) : null}
        </div>
        <div className="home-detail-column home-detail-column-secondary">
          <SharedAcademicPreview now={now} schoolData={schoolData} academicData={academicData} onNavigate={onNavigate} />
          <Stage3MealPreview now={now} schoolData={schoolData} onNavigate={onNavigate} />
        </div>
      </div>
    </>
  )
}

function cloneWeeklySchedule(schedule) {
  return JSON.parse(JSON.stringify(schedule))
}

function mergeVisibleTimetableOverrides(sharedOverrides, personalOverrides, now) {
  const shared = pruneExpiredOverrides(sharedOverrides || {}, now)
  const personal = pruneExpiredOverrides(personalOverrides || {}, now)
  const merged = { ...shared }
  for (const [date, periods] of Object.entries(personal)) {
    merged[date] = { ...(merged[date] || {}), ...periods }
  }
  return merged
}

function formatWeekRange(weekDates) {
  const first = weekDates[0]
  const last = weekDates[weekDates.length - 1]
  if (first.getMonth() === last.getMonth()) {
    return `${first.getMonth() + 1}월 ${first.getDate()}–${last.getDate()}일`
  }
  return `${first.getMonth() + 1}월 ${first.getDate()}일–${last.getMonth() + 1}월 ${last.getDate()}일`
}

function TimetablePage({
  now,
  weeklySchedule,
  overrides,
  sharedWeeklySchedule,
  sharedOverrides,
  personalWeeklySchedule,
  personalOverrides,
  onSaveWeekly,
  onSaveOverrides,
  onSavePersonalWeekly,
  onSavePersonalOverrides,
  activity,
  profile,
  schoolData,
  requireOnline = () => true,
}) {
  const movingClass = Number(profile?.classNumber) >= 7 && Number(profile?.classNumber) <= 15
  const displayOverrides = movingClass
    ? mergeVisibleTimetableOverrides(sharedOverrides, personalOverrides, now)
    : overrides
  const [editing, setEditing] = useState(false)
  const [editScope, setEditScope] = useState('shared')
  const [changeScope, setChangeScope] = useState('shared')
  const [draft, setDraft] = useState(() => cloneWeeklySchedule(weeklySchedule))
  const [changeOpen, setChangeOpen] = useState(false)
  const [changeDate, setChangeDate] = useState(() => dateKey(now))
  const [changePeriod, setChangePeriod] = useState(1)
  const [changeSubject, setChangeSubject] = useState('')
  const [weekAnchor, setWeekAnchor] = useState(() => getTimetableWeekAnchor(now))

  const weekDates = useMemo(() => getWeekDates(weekAnchor), [dateKey(weekAnchor)])
  const weekClosureByDate = useMemo(() => Object.fromEntries(
    weekDates
      .map((date) => [
        dateKey(date),
        schoolClosureForDate(
          date,
          schoolData?.academicEvents,
          getScheduleForDate(date, weeklySchedule, displayOverrides),
          schoolData?.schoolClosures,
        ),
      ])
      .filter(([, closure]) => Boolean(closure)),
  ), [weekDates.map(dateKey).join('|'), schoolData?.academicEvents, schoolData?.schoolClosures, weeklySchedule, displayOverrides])
  const currentClosure = schoolClosureForDate(
    now,
    schoolData?.academicEvents,
    getScheduleForDate(now, weeklySchedule, displayOverrides),
    schoolData?.schoolClosures,
  )
  const baseCurrentState = getSchoolState(now, weeklySchedule, displayOverrides)
  const currentState = currentClosure
    ? { ...baseCurrentState, kind: 'off', schedule: [], current: null, next: null, closure: currentClosure }
    : baseCurrentState

  useEffect(() => {
    setWeekAnchor(getTimetableWeekAnchor(now))
  }, [dateKey(now)])
  const todayKey = dateKey(now)
  const selectedDate = dateFromKey(changeDate)
  const selectedDay = getDayForDate(selectedDate)
  const selectedDateIsPast = Boolean(changeDate && changeDate < todayKey)
  const selectedDateIsToday = changeDate === todayKey
  const selectedClosure = schoolClosureForDate(
    selectedDate,
    schoolData?.academicEvents,
    selectedDate ? getScheduleForDate(selectedDate, weeklySchedule, displayOverrides) : [],
    schoolData?.schoolClosures,
  )
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const availablePeriods = selectedDay && !selectedDateIsPast && !selectedClosure
    ? getPeriodsForDay(selectedDay.id).filter((period) => !selectedDateIsToday || timeToMinutes(period.end) > nowMinutes)
    : []
  const availablePeriodSignature = availablePeriods.map((period) => period.number).join(',')
  const selectedPeriodIsAvailable = availablePeriods.some((period) => period.number === changePeriod)
  const changeBaseSchedule = movingClass && changeScope === 'shared'
    ? sharedWeeklySchedule
    : weeklySchedule
  const baseSubject = selectedDay ? changeBaseSchedule?.[selectedDay.id]?.[changePeriod] || '' : ''

  useEffect(() => {
    if (!selectedPeriodIsAvailable) {
      setChangePeriod(availablePeriods[0]?.number || 1)
    }
  }, [changeDate, availablePeriodSignature])

  useEffect(() => {
    setChangeSubject('')
  }, [changePeriod])

  const weekChanges = weekDates.flatMap((date, dayIndex) =>
    getScheduleForDate(date, weeklySchedule, displayOverrides)
      .filter((period) => period.isOverride)
      .map((period) => ({
        date,
        dayLabel: WEEKDAYS[dayIndex].label,
        ...period,
        activity: activity?.[activityKey('timetable', `${dateKey(date)}-${period.number}`)] || null,
        scope: movingClass && Object.prototype.hasOwnProperty.call(personalOverrides?.[dateKey(date)] || {}, period.number)
          ? 'personal'
          : 'shared',
      })),
  ).sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)) || a.number - b.number)

  function startEditing(scope = 'shared') {
    if (!requireOnline('시간표를 수정')) return
    const nextScope = movingClass ? scope : 'shared'
    const source = nextScope === 'personal' ? personalWeeklySchedule : (sharedWeeklySchedule || weeklySchedule)
    setEditScope(nextScope)
    setDraft(cloneWeeklySchedule(source))
    setChangeOpen(false)
    setEditing(true)
  }

  function openChange(scope = 'shared') {
    if (!requireOnline('시간표를 수정')) return
    const initialDate = nextOpenSchoolDate(now, schoolData?.academicEvents, {
      includeAnchor: currentState.kind !== 'done',
      scheduleForDate: (date) => getScheduleForDate(date, weeklySchedule, displayOverrides),
      cachedClosures: schoolData?.schoolClosures,
    })
    setChangeScope(movingClass ? scope : 'shared')
    setChangeDate(dateKey(initialDate))
    setChangeSubject('')
    setChangeOpen(true)
  }

  function updateDraft(dayId, period, value) {
    setDraft((current) => ({
      ...current,
      [dayId]: {
        ...current[dayId],
        [period]: value.slice(0, 20),
      },
    }))
  }

  async function saveBaseSchedule() {
    if (!requireOnline('시간표를 수정')) return
    const sourceSchedule = movingClass && editScope === 'personal'
      ? personalWeeklySchedule
      : (sharedWeeklySchedule || weeklySchedule)
    const changedCells = WEEKDAYS.flatMap((day) =>
      PERIODS
        .filter((period) => period.number <= day.regularPeriodCount)
        .filter((period) => String(sourceSchedule?.[day.id]?.[period.number] || '').trim() !== String(draft?.[day.id]?.[period.number] || '').trim())
        .map((period) => ({ dayId: day.id, period: period.number })),
    )

    if (!changedCells.length) {
      setEditing(false)
      return
    }

    const saved = movingClass && editScope === 'personal'
      ? await onSavePersonalWeekly(draft)
      : await onSaveWeekly(draft)
    if (!saved) return
    if (!(movingClass && editScope === 'personal')) recordClassActivities(profile, [
      { entityType: 'timetable', entityId: 'weekly', action: 'edited' },
      ...changedCells.map(({ dayId, period }) => ({
        entityType: 'timetable',
        entityId: 'base-' + dayId + '-' + period,
        action: 'edited',
      })),
    ]).catch((error) => console.error('Timetable attribution save failed:', error))
    setEditing(false)
  }

  async function saveChange() {
    if (!selectedDay || !selectedPeriodIsAvailable) return
    if (!requireOnline('시간표를 수정')) return
    const subject = changeSubject.trim()
    if (!subject) return
    const sourceOverrides = movingClass && changeScope === 'personal'
      ? personalOverrides
      : (sharedOverrides || overrides)
    const activityAction = sourceOverrides?.[changeDate]?.[changePeriod] ? 'edited' : 'added'

    const next = { ...sourceOverrides }
    const dateOverrides = { ...(next[changeDate] || {}) }

    if (subject === baseSubject.trim()) {
      delete dateOverrides[changePeriod]
    } else {
      dateOverrides[changePeriod] = subject
    }

    if (Object.keys(dateOverrides).length) next[changeDate] = dateOverrides
    else delete next[changeDate]

    const saved = movingClass && changeScope === 'personal'
      ? await onSavePersonalOverrides(next)
      : await onSaveOverrides(next)
    if (!saved) return
    setWeekAnchor(selectedDate)
    if (!(movingClass && changeScope === 'personal')) recordClassActivities(profile, [{
      entityType: 'timetable',
      entityId: `${changeDate}-${changePeriod}`,
      action: activityAction,
    }]).catch((error) => console.error('Timetable change attribution save failed:', error))
    setChangeSubject('')
    setChangeOpen(false)
  }

  async function removeChange(targetDate, period, scope = 'shared') {
    if (!requireOnline('시간표를 수정')) return
    const key = dateKey(targetDate)
    const source = movingClass && scope === 'personal' ? personalOverrides : (sharedOverrides || overrides)
    const next = { ...source }
    const dateOverrides = { ...(next[key] || {}) }
    delete dateOverrides[period]
    if (Object.keys(dateOverrides).length) next[key] = dateOverrides
    else delete next[key]
    if (movingClass && scope === 'personal') {
      await onSavePersonalOverrides(next)
      return
    }
    const saved = await onSaveOverrides(next)
    if (!saved) return
    recordClassActivities(profile, [{
      entityType: 'timetable',
      entityId: `${key}-${period}`,
      action: 'edited',
    }]).catch((error) => console.error('Timetable removal attribution save failed:', error))
  }

  useEffect(() => {
    document.dispatchEvent(new Event('school:timetable-motion-sync'))
  }, [
    editing,
    weekAnchor,
    now,
    weeklySchedule,
    overrides,
    sharedWeeklySchedule,
    sharedOverrides,
    personalWeeklySchedule,
    personalOverrides,
  ])
  async function clearAllChanges() {
    const currentOverrides = overrides || {}
    if (!Object.keys(currentOverrides).length) return
    if (!requireOnline('시간표를 수정')) return
    const removedEntries = Object.entries(currentOverrides).flatMap(([date, periods]) =>
      Object.keys(periods || {}).map((period) => ({
        entityType: 'timetable',
        entityId: `${date}-${period}`,
        action: 'edited',
      })),
    )
    const saved = await onSaveOverrides({})
    if (!saved) return
    if (removedEntries.length) {
      recordClassActivities(profile, removedEntries)
        .catch((error) => console.error('Timetable clear attribution save failed:', error))
    }
  }

  return (
    <section className="timetable-page">
      <header className={`timetable-header ${movingClass ? 'has-moving-actions' : ''}`}>
        <div>
          <p className="date-label">{editing ? `${editScope === 'personal' ? '개인' : '공동'} 기본 시간표` : '이번 주'}</p>
          <h1>시간표</h1>
        </div>
        {!editing ? (
          movingClass ? (
            <div className="timetable-actions timetable-actions-moving" aria-label="시간표 변경 종류">
              <button className="timetable-action" onClick={() => startEditing('shared')}><span>공동 기본</span><small>주간표 수정</small></button>
              <button className="timetable-action primary" onClick={() => openChange('shared')}><span>공동 임시</span><small>날짜별 변경</small></button>
              <button className="timetable-action" onClick={() => startEditing('personal')}><span>개인 기본</span><small>주간표 수정</small></button>
              <button className="timetable-action primary" onClick={() => openChange('personal')}><span>개인 임시</span><small>날짜별 변경</small></button>
            </div>
          ) : (
            <div className="timetable-actions">
              <button className="timetable-action" onClick={() => startEditing('shared')}>기본 수정</button>
              <button className="timetable-action primary" onClick={() => openChange('shared')}>변경 추가</button>
            </div>
          )
        ) : null}
      </header>

      <div className="week-summary">
        <strong>{editing ? `${editScope === 'personal' ? '개인' : '공동'} · 월–금 기본 시간표` : formatWeekRange(weekDates)}</strong>
        <div className="week-legend">
          {!editing ? <span className="legend-item"><i className="legend-dot" />변경</span> : null}
          {!editing ? <span className="legend-item"><i className="legend-ring" />현재</span> : null}
          {!editing && activity?.[activityKey('timetable', 'weekly')] ? (
            <span className="activity-attribution timetable-attribution">{activityLabel(activity[activityKey('timetable', 'weekly')])}</span>
          ) : null}
          {editing ? <span>7교시는 수·금만</span> : null}
        </div>
      </div>

      <div className="week-table-wrap">
        <div className="week-grid">
          <div className="week-corner">교시</div>
          {weekDates.map((date, index) => (
            <div
              className={`week-day-head ${dateKey(date) === todayKey && !editing ? 'today' : ''} ${!editing && weekClosureByDate[dateKey(date)] ? 'is-school-closed' : ''}`.trim()}
              key={WEEKDAYS[index].id}
            >
              <strong>{WEEKDAYS[index].label}</strong>
              <span>{date.getMonth() + 1}/{date.getDate()}</span>
              {!editing && weekClosureByDate[dateKey(date)] ? (
                <em className="school-closed-badge">휴업</em>
              ) : null}
            </div>
          ))}

          {PERIODS.map((period) => (
            <React.Fragment key={period.number}>
              <div className="week-period-label">
                <strong>{period.number}</strong>
                <span>{period.start}</span>
              </div>

              {WEEKDAYS.map((day, dayIndex) => {
                const date = weekDates[dayIndex]
                const daySchedule = getScheduleForDate(date, weeklySchedule, displayOverrides)
                const item = daySchedule.find((entry) => entry.number === period.number)
                const outsideBaseSchedule = period.number > day.regularPeriodCount
                const schoolClosure = weekClosureByDate[dateKey(date)] || null

                if (editing) {
                  if (outsideBaseSchedule) {
                    return <div className="week-cell not-applicable" key={`${day.id}-${period.number}`}>—</div>
                  }
                  return (
                    <div className="week-cell editor-cell" key={`${day.id}-${period.number}`}>
                      <input
                        aria-label={`${day.label}요일 ${period.number}교시`}
                        value={draft?.[day.id]?.[period.number] || ''}
                        onChange={(event) => updateDraft(day.id, period.number, event.target.value)}
                        placeholder={movingClass && editScope === 'personal'
                          ? (sharedWeeklySchedule?.[day.id]?.[period.number] || '—')
                          : '—'}
                        maxLength={20}
                        autoComplete="off"
                      />
                    </div>
                  )
                }

                if (schoolClosure) {
                  return (
                    <div
                      className={`week-cell is-school-closed ${period.number === 1 ? 'is-school-closed-label' : ''}`.trim()}
                      key={`${day.id}-${period.number}`}
                      aria-label={period.number === 1 ? `${schoolClosure.label} 휴업일` : undefined}
                    >
                      {period.number === 1 ? (
                        <span className="school-closed-copy">
                          <strong>{schoolClosure.label}</strong>
                          <small>휴업일</small>
                        </span>
                      ) : null}
                    </div>
                  )
                }

                if (outsideBaseSchedule && !item?.isOverride) {
                  return <div className="week-cell not-applicable" key={`${day.id}-${period.number}`}>—</div>
                }
                const cellActivity = item?.isOverride
                  ? activity?.[activityKey('timetable', dateKey(date) + '-' + period.number)] || null
                  : activity?.[activityKey('timetable', 'base-' + day.id + '-' + period.number)] || null
                const isToday = dateKey(date) === todayKey
                const visualState = isToday ? getPeriodVisualState(now, period) : null
                const isCurrent = visualState === 'current'
                const isPast = visualState === 'past'
                const isNext = isToday && !isCurrent && currentState.next?.number === period.number
                const classes = [
                  'week-cell',
                  item?.subject?.trim() ? '' : 'empty',
                  item?.isOverride ? 'is-override' : '',
                  isPast ? 'is-past' : '',
                  isCurrent ? 'is-current' : '',
                  isNext ? 'is-next' : '',
                ].filter(Boolean).join(' ')

                return (
                  <div className={classes} key={`${day.id}-${period.number}`}>
                    {item?.isOverride ? <span className="change-dot" aria-label="변경 시간표" /> : null}
                    <span className="subject">{item?.subject?.trim() || '—'}</span>
                  </div>
                )
              })}
            </React.Fragment>
          ))}
        </div>
      </div>

      {editing ? (
        <div className="editor-actions">
          <button className="editor-button" onClick={() => setEditing(false)}>취소</button>
          <button className="editor-button save" onClick={saveBaseSchedule}>저장</button>
        </div>
      ) : null}

      <UnifiedBottomSheet
        open={changeOpen && !editing}
        onClose={() => setChangeOpen(false)}
        title={movingClass ? `${changeScope === 'personal' ? '개인' : '공동'} 임시 시간표 변경` : '변경 시간표 추가'}
        subtitle="기본 시간표는 그대로 두고 선택한 날짜에만 적용됩니다. 지나면 자동으로 기본 시간표로 돌아옵니다."
        ariaLabel={movingClass ? `${changeScope === 'personal' ? '개인' : '공동'} 임시 시간표 변경` : '변경 시간표 추가'}
        className="timetable-unified-sheet"
      >
        <div className="timetable-sheet-form">
          <div className="timetable-sheet-primary-grid">
            <label className="change-field timetable-date-field">
              <span>날짜</span>
              <span className="timetable-control-shell timetable-date-shell">
                <span className="timetable-native-date-value" aria-hidden="true">{nativeDateDisplay(changeDate)}</span>
                <input
                  type="date"
                  value={changeDate}
                  min={todayKey}
                  onChange={(event) => {
                    setChangeDate(event.target.value)
                    setChangeSubject('')
                  }}
                />
              </span>
            </label>
            <label className="change-field timetable-period-field">
              <span>교시</span>
              <span className="timetable-control-shell timetable-period-shell">
                <select
                  value={selectedPeriodIsAvailable ? changePeriod : ''}
                  onChange={(event) => setChangePeriod(Number(event.target.value))}
                  disabled={!selectedDay || !availablePeriods.length}
                >
                  {availablePeriods.map((period) => (
                    <option value={period.number} key={period.number}>{period.number}교시</option>
                  ))}
                </select>
              </span>
            </label>
          </div>
          <label className="change-field">
            <span>변경 과목</span>
            <input
              value={changeSubject}
              onChange={(event) => setChangeSubject(event.target.value)}
              placeholder="변경된 과목 입력"
              maxLength={20}
              disabled={!selectedDay || !availablePeriods.length}
            />
          </label>
          {!selectedDay ? (
            <p className="change-warning">토·일요일에는 정규 시간표를 변경할 수 없어.</p>
          ) : selectedDateIsPast ? (
            <p className="change-warning">지난 날짜의 시간표는 변경할 수 없어.</p>
          ) : selectedClosure ? (
            <p className="change-warning">{selectedClosure.label} · 휴업일에는 정규 시간표 변경을 추가할 수 없습니다.</p>
          ) : !availablePeriods.length ? (
            <p className="change-warning">오늘 이미 끝난 교시는 변경할 수 없어.</p>
          ) : (
            <p className="change-base">기본: {baseSubject.trim() || '미설정'}</p>
          )}
          <div className="timetable-sheet-actions">
            <button type="button" onClick={() => setChangeOpen(false)}>취소</button>
            <button
              type="button"
              className="save-change"
              onClick={saveChange}
              disabled={!selectedDay || !selectedPeriodIsAvailable || !changeSubject.trim()}
            >
              변경 저장
            </button>
          </div>
        </div>
      </UnifiedBottomSheet>

      {!editing && weekChanges.length ? (
        <section className="week-changes">
          <div className="week-changes-head">
            <h2>이번 주 변경</h2>
            {!movingClass ? <button className="clear-changes" onClick={clearAllChanges}>변경 모두 지우기</button> : null}
          </div>
          <div className="change-list">
            {weekChanges.map((change) => (
              <div className="change-item" key={`${dateKey(change.date)}-${change.number}`}>
                <div className="change-item-main">
                  <strong>{change.date.getMonth() + 1}/{change.date.getDate()} {change.dayLabel} · {change.number}교시{movingClass ? ` · ${change.scope === 'personal' ? '개인' : '공동'}` : ''}</strong>
                  <span>{change.baseSubject.trim() || '미설정'} → {change.subject.trim() || '수업 없음'}</span>
                  {change.activity ? <small className="activity-attribution">{activityLabel(change.activity)}</small> : null}
                </div>
                <button className="remove-change" onClick={() => removeChange(change.date, change.number, change.scope)}>되돌리기</button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  )
}

function stopInlineIndicatorStyles(indicator) {
  indicator.style.width = ''
  indicator.style.transform = ''
  indicator.style.borderRadius = ''
  indicator.style.transition = ''
  indicator.style.removeProperty('will-change')
}

function useNavSpring(activeIndex) {
  const navRef = useRef(null)
  const indicatorRef = useRef(null)
  const buttonRefs = useRef([])
  const physicsRef = useRef({
    x: 0,
    velocity: 0,
    targetX: 0,
    baseWidth: 0,
    initialized: false,
    frame: null,
    lastTime: 0,
  })

  useLayoutEffect(() => {
    const nav = navRef.current
    const indicator = indicatorRef.current
    const targetButton = buttonRefs.current[activeIndex]
    if (!nav || !indicator || !targetButton) return undefined

    const physics = physicsRef.current
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    indicator.dataset.springMotion = 'true'
    nav.dataset.elasticShell = 'true'
    nav.style.setProperty('--nav-shell-scale-x', '1')
    nav.style.setProperty('--nav-shell-shift-x', '0px')
    const navPadding = Number.parseFloat(window.getComputedStyle(nav).getPropertyValue('--nav-padding')) || 5
    indicator.style.setProperty('left', '0px', 'important')
    indicator.style.setProperty('transition', 'none', 'important')

    function paint() {
      const speed = Math.abs(physics.velocity)
      const stretch = Math.min(speed * 0.032, 18)
      const movingRight = physics.velocity > 0
      const movingLeft = physics.velocity < 0
      const visualX = movingLeft ? physics.x - stretch : physics.x
      const visualWidth = physics.baseWidth + stretch
      const compression = Math.min(speed / 18000, 0.028)
      const visualRight = visualX + visualWidth
      const leftShellStretch = Math.max(0, navPadding - visualX)
      const rightShellStretch = Math.max(0, visualRight - (nav.clientWidth - navPadding))
      const shellScaleX = (nav.clientWidth + leftShellStretch + rightShellStretch) / nav.clientWidth
      const shellShiftX = (rightShellStretch - leftShellStretch) / 2
      nav.style.setProperty('--nav-shell-scale-x', shellScaleX.toFixed(5))
      nav.style.setProperty('--nav-shell-shift-x', `${shellShiftX}px`)

      indicator.style.width = `${visualWidth}px`
      indicator.style.setProperty('transform', `translate3d(${visualX}px, 0, 0) scaleY(${1 - compression})`, 'important')
      indicator.style.setProperty('border-radius', `${Math.max(16, 20 - stretch * 0.08)}px`, 'important')
      indicator.dataset.direction = movingRight ? 'right' : movingLeft ? 'left' : 'still'
    }

    function measure(immediate = false) {
      const navRect = nav.getBoundingClientRect()
      const buttonRect = targetButton.getBoundingClientRect()
      physics.targetX = buttonRect.left - navRect.left
      physics.baseWidth = buttonRect.width

      if (!physics.initialized || immediate || reduceMotion) {
        physics.initialized = true
        physics.x = physics.targetX
        physics.velocity = 0
        paint()
      }
    }

    function stopAnimation() {
      if (physics.frame !== null) {
        cancelAnimationFrame(physics.frame)
        physics.frame = null
      }
    }

    function animate(time) {
      if (!physics.lastTime) physics.lastTime = time
      const dt = Math.min((time - physics.lastTime) / 1000, 0.032)
      physics.lastTime = time

      const stiffness = 56
      const damping = 10.5
      const mass = 1
      const displacement = physics.x - physics.targetX
      const springForce = -stiffness * displacement
      const dampingForce = -damping * physics.velocity
      const acceleration = (springForce + dampingForce) / mass

      physics.velocity += acceleration * dt
      physics.x += physics.velocity * dt
      paint()

      const settled = Math.abs(physics.x - physics.targetX) < 0.06 && Math.abs(physics.velocity) < 0.06
      if (settled) {
        physics.x = physics.targetX
        physics.velocity = 0
        physics.lastTime = 0
        physics.frame = null
        paint()
        return
      }

      physics.frame = requestAnimationFrame(animate)
    }

    stopAnimation()
    measure(!physics.initialized)

    if (!reduceMotion && Math.abs(physics.x - physics.targetX) > 0.01) {
      physics.lastTime = 0
      physics.frame = requestAnimationFrame(animate)
    }

    const handleViewportChange = () => {
      stopAnimation()
      physics.lastTime = 0
      measure(true)
    }

    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('orientationchange', handleViewportChange)
    window.visualViewport?.addEventListener('resize', handleViewportChange)

    return () => {
      stopAnimation()
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('orientationchange', handleViewportChange)
      window.visualViewport?.removeEventListener('resize', handleViewportChange)
    }
  }, [activeIndex])

  return { navRef, indicatorRef, buttonRefs }
}

function AppShell({ profile }) {
  const [activeTab, setActiveTab] = useState('home')
  const [contentDirection, setContentDirection] = useState(1)
  const [aiOpen, setAiOpen] = useState(false)
  const [homeSignalsReady, setHomeSignalsReady] = useState(false)
  const [studyStatusLaunchReady, setStudyStatusLaunchReady] = useState(() => navigator.onLine === false)
  const launchHomeSurfaceRef = useRef(null)

  useLayoutEffect(() => {
    const resetScroll = () => {
      window.scrollTo(0, 0)
      const scroller = document.scrollingElement
      if (scroller) scroller.scrollTop = 0
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }
    resetScroll()
    const frame = window.requestAnimationFrame(resetScroll)
    return () => window.cancelAnimationFrame(frame)
  }, [activeTab])

  const { toast, requireOnline } = useNetworkGuard()
  const now = useNow()
  const {
    weeklySchedule,
    overrides,
    commitWeeklySchedule,
    commitOverrides,
    sharedWeeklySchedule,
    sharedOverrides,
    personalWeeklySchedule,
    personalOverrides,
    commitPersonalWeeklySchedule,
    commitPersonalOverrides,
    refreshSharedTimetable,
    launchReady: timetableLaunchReady,
  } = useSharedTimetable(profile, now)
  const schoolData = useSchoolData(now, profile)
  const reminderTimetable = useMemo(() => ({
    weeklySchedule: sharedWeeklySchedule,
    overrides: sharedOverrides,
  }), [sharedWeeklySchedule, sharedOverrides])
  const todoData = useTodos(profile, reminderTimetable)
  const presence = useClassPresence(profile)
  const academicData = useSharedAcademic(profile)

  useEffect(() => {
    const pending = window.__shubLaunchStudyStatus
    if (!pending || typeof pending.then !== 'function') {
      setStudyStatusLaunchReady(true)
      return undefined
    }

    let cancelled = false
    pending.then((ready) => {
      if (!cancelled && ready === true) setStudyStatusLaunchReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const launchHomeReady = presence?.ready === true
    && homeSignalsReady === true
    && studyStatusLaunchReady === true
    && todoData.ready === true
    && timetableLaunchReady === true
  const localDesignPreview = isLocalDesignPreview({
    isDevelopment: import.meta.env.DEV,
    hostname: window.location.hostname,
  })

  useEffect(() => {
    const launch = window.__shubLaunch
    if (!launch) return undefined

    launch.progress?.(launchHomeReady ? .985 : .86)
    let paintFrame = null
    let stablePaintFrames = 0
    let finished = false

    const homeSurfaceHasPaintableLayout = () => {
      const stack = launchHomeSurfaceRef.current
      if (!stack?.isConnected) return false

      const content = stack.closest('.app-content.tab-home')
      if (!content) return false

      const contentRect = content.getBoundingClientRect()
      const stackRect = stack.getBoundingClientRect()
      if (contentRect.width <= 0 || contentRect.height <= 0 || stackRect.width <= 0 || stackRect.height <= 0) {
        return false
      }

      // For local design imports, reveal the real mounted UI without waiting
      // for optional/live home cards. Production retains its full paint gate.
      if (localDesignPreview) return true

      const surfaces = stack.querySelectorAll(
        '.current-class-card, .preview-home-signals, .todo-home-preview, .academic-preview, .home-timetable-preview, .meal-preview',
      )
      if (surfaces.length < 5) return false

      return Array.from(surfaces).every((node) => {
        const rect = node.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      })
    }

    const finishAfterPaint = () => {
      paintFrame = null
      if (finished) return

      if (homeSurfaceHasPaintableLayout()) stablePaintFrames += 1
      else stablePaintFrames = 0

      if (stablePaintFrames < 2) {
        paintFrame = window.requestAnimationFrame(finishAfterPaint)
        return
      }

      finished = true
      launch.progress?.(.995)
      launch.ready?.({ settleMs: 24 })
    }

    const requestFinishAfterPaint = () => {
      if (finished || paintFrame !== null) return
      paintFrame = window.requestAnimationFrame(finishAfterPaint)
    }

    if (launchHomeReady) requestFinishAfterPaint()

    // Home presence totals and the current Study snapshot may release early
    // once this launch has fresh status data. Board, meals, academic and roster
    // warmups remain background work, while the 2s fallback bounds slow sources.
    const fallback = window.setTimeout(requestFinishAfterPaint, 2000)

    return () => {
      window.clearTimeout(fallback)
      if (paintFrame !== null) window.cancelAnimationFrame(paintFrame)
    }
  }, [launchHomeReady])
  const activity = useClassActivity(profile)
  const timetableActivityRevision = useMemo(() => Object.values(activity || {}).reduce((latest, item) => (
    item?.entityType === 'timetable' ? Math.max(latest, Number(item.updatedAt || 0)) : latest
  ), 0), [activity])
  const name = profile.name
  const activeIndex = tabs.findIndex((tab) => tab.id === activeTab)
  const activeTabRef = useRef(activeTab)
  const activeIndexRef = useRef(activeIndex)
  activeTabRef.current = activeTab
  activeIndexRef.current = activeIndex
  const { navRef, indicatorRef, buttonRefs } = useNavSpring(activeIndex)

  const aiContext = useMemo(() => {
    const timetableDays = Array.from({ length: 14 }, (_, offset) => {
      const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0, 0)
      return {
        date: dateKey(targetDate),
        periods: getScheduleForDate(targetDate, weeklySchedule, overrides).map((period) => ({
          number: period.number,
          subject: period.subject || '',
          baseSubject: period.baseSubject || period.subject || '',
          isOverride: Boolean(period.isOverride),
          start: period.start || '',
          end: period.end || '',
        })),
      }
    })
    return buildSchoolAIContext({
      now,
      todos: todoData.todos,
      timetableDays,
      academicEvents: schoolData?.academicEvents || [],
      customAcademicEvents: academicData?.events || [],
      mealRanges: schoolData?.mealRanges || {},
    })
  }, [now, weeklySchedule, overrides, todoData.todos, schoolData?.academicEvents, schoolData?.mealRanges, academicData?.events])

  const aiConflictContext = useMemo(() => {
    const sharedReminderContext = buildSchoolAIContext({
      now,
      todos: todoData.sharedTodos || todoData.todos,
    })
    return {
      ...aiContext,
      reminders: sharedReminderContext.reminders,
    }
  }, [aiContext, now, todoData.sharedTodos, todoData.todos])

  async function enrichImportedAIReminder(savedId, item, sourceClaim) {
    if (!savedId || !sourceClaim?.claimId || !sourceClaim.files?.length) return
    const files = sourceClaim.files.slice(0, 4)
    const targetHint = [
      sourceClaim.text,
      'S-Hub AI가 선택한 리마인더: ' + String(item?.title || '').trim(),
      '분류: ' + String(item?.type || 'task'),
      '마감: ' + String(item?.dueDate || '') + (item?.dueTime ? ' ' + item.dueTime : ''),
      '첨부 전체에서 위 리마인더와 직접 관련된 내용만 골라 요약해 주세요.',
    ].filter(Boolean).join('\n')

    const uploadsPromise = Promise.all(files.map(async (file, index) => {
      try {
        await todoData.uploadOriginalAttachment(savedId, file, 'a' + index)
        return true
      } catch (error) {
        console.error('S-Hub AI reminder original ' + (index + 1) + ' save failed:', error)
        return false
      }
    }))

    const previewSummary = item?.previewSummary?.overview ? item.previewSummary : null
    let parsed = previewSummary ? { summary: previewSummary, attachment: null } : null
    for (let attempt = 0; attempt < 2 && !parsed?.summary; attempt += 1) {
      try {
        parsed = await parseReminderWithAI(targetHint, new Date(), files)
      } catch (error) {
        console.error('S-Hub AI imported reminder summary attempt ' + (attempt + 1) + ' failed:', error)
      }
      if (!parsed?.summary && attempt === 0 && navigator.onLine !== false) {
        await new Promise((resolve) => window.setTimeout(resolve, 1200))
      }
    }

    const uploadResults = await uploadsPromise
    const originalsReady = uploadResults.every(Boolean)

    try {
      if (parsed?.summary) {
        const summary = originalsReady ? withAttachmentManifest(parsed.summary, files) : parsed.summary
        await todoData.enrichTodo(savedId, {
          summary,
          attachment: parsed.attachment || null,
        })
      } else {
        const fallback = {
          overview: '첨부 내용의 자동 요약을 완료하지 못했습니다. 원본 파일에서 내용을 확인해 주세요.',
          sections: [],
        }
        await todoData.enrichTodo(savedId, {
          summary: originalsReady ? withAttachmentManifest(fallback, files) : fallback,
          attachment: null,
        })
      }
      completeSchoolAIReminderSource(sourceClaim.claimId)
    } catch (error) {
      console.error('S-Hub AI imported reminder summary save failed:', error)
      releaseSchoolAIReminderSource(sourceClaim.claimId)
    }
  }

  async function importAIItems(items) {
    const saved = []
    const failed = []
    const timetableItems = []
    const seenReminder = new Set()
    const seenAcademic = new Set()
    const seenTimetable = new Set()

    for (const item of Array.isArray(items) ? items : []) {
      if (!item || item.valid === false) {
        failed.push({ item, message: '필수 정보를 확인해줘.' })
        continue
      }

      try {
        if (item.kind === 'reminder') {
          const batchKey = `${String(item.title || '').trim().toLowerCase()}|${item.dueDate}|${item.dueTime || ''}`
          if (seenReminder.has(batchKey)) throw new Error('같은 분석 결과 안에 동일한 리마인더가 두 번 있어.')
          seenReminder.add(batchKey)
          const targetId = item.resolution === 'replace' ? String(item.existingId || '') : ''
          if (item.resolution === 'replace' && !targetId) throw new Error('수정할 기존 리마인더를 찾지 못했어.')
          const sourceClaim = claimSchoolAIReminderSource()
          const previewSummary = item?.previewSummary?.overview ? item.previewSummary : null
          let savedId = ''
          try {
            savedId = await todoData.saveTodo({
              id: targetId,
              type: item.type,
              title: item.title,
              dueDate: item.dueDate,
              dueTime: item.dueTime || '',
              ...(previewSummary
                ? { summary: previewSummary }
                : sourceClaim?.files?.length
                  ? { summary: createPendingReminderSummary(sourceClaim.files) }
                  : {}),
            })
            if (!savedId) throw new Error('리마인더를 저장하지 못했어.')
          } catch (error) {
            if (sourceClaim?.claimId) releaseSchoolAIReminderSource(sourceClaim.claimId)
            throw error
          }
          if (sourceClaim?.files?.length) void enrichImportedAIReminder(savedId, item, sourceClaim)
          saved.push({ item, id: savedId })
          continue
        }

        if (item.kind === 'academic') {
          const batchKey = `${String(item.title || '').trim().toLowerCase()}|${item.startDate}|${item.endDate}`
          if (seenAcademic.has(batchKey)) throw new Error('같은 분석 결과 안에 동일한 학사일정이 두 번 있어.')
          seenAcademic.add(batchKey)
          const targetId = item.resolution === 'replace' ? String(item.existingId || '') : ''
          if (item.resolution === 'replace' && item.existingSource !== 'custom') {
            throw new Error('공식 학사일정은 AI가 수정하지 않아.')
          }
          const savedEvent = await academicData.saveEvent({
            id: targetId,
            title: item.title,
            startDate: item.startDate,
            endDate: item.endDate,
            detail: item.detail || '',
            important: Boolean(item.important),
          })
          if (!savedEvent?.id) throw new Error('학사일정을 저장하지 못했어.')
          saved.push({ item, id: savedEvent.id })
          continue
        }

        if (item.kind === 'timetable_change') {
          const slot = `${item.date}-${item.period}`
          if (seenTimetable.has(slot)) throw new Error('같은 분석 결과 안에 동일한 교시 변경이 두 번 있어.')
          seenTimetable.add(slot)
          const targetDate = dateFromKey(item.date)
          const targetDay = targetDate ? getDayForDate(targetDate) : null
          const allowed = targetDay
            ? getPeriodsForDay(targetDay.id).some((period) => period.number === Number(item.period))
            : false
          if (!targetDate || !targetDay || !allowed) throw new Error('이 날짜에는 선택한 교시를 변경할 수 없어.')
          timetableItems.push({ ...item, targetDay })
          continue
        }

        throw new Error('지원하지 않는 일정 종류야.')
      } catch (error) {
        failed.push({ item, message: error?.message || '저장 실패' })
      }
    }

    if (timetableItems.length) {
      const movingClass = Number(profile?.classNumber) >= 7 && Number(profile?.classNumber) <= 15
      const sourceOverrides = movingClass ? personalOverrides : overrides
      const nextOverrides = { ...sourceOverrides }
      const applied = []
      const activities = []

      timetableItems.forEach((item) => {
        const dateOverrides = { ...(nextOverrides[item.date] || {}) }
        const beforeSubject = String(dateOverrides[item.period] || '')
        const nextSubject = String(item.subject || '').trim().slice(0, 20)
        const baseSubject = String(weeklySchedule?.[item.targetDay.id]?.[item.period] || '').trim()

        if (!nextSubject) {
          failed.push({ item, message: '변경 과목이 비어 있어.' })
          return
        }

        if (nextSubject === baseSubject) delete dateOverrides[item.period]
        else dateOverrides[item.period] = nextSubject

        if (Object.keys(dateOverrides).length) nextOverrides[item.date] = dateOverrides
        else delete nextOverrides[item.date]

        const afterSubject = String(nextOverrides?.[item.date]?.[item.period] || '')
        if (beforeSubject === afterSubject) {
          saved.push({ item, id: `${item.date}-${item.period}`, unchanged: true })
          return
        }

        applied.push(item)
        activities.push({
          entityType: 'timetable',
          entityId: `${item.date}-${item.period}`,
          action: beforeSubject ? 'edited' : 'added',
        })
      })

      if (applied.length) {
        try {
          const committed = movingClass
            ? await commitPersonalOverrides(nextOverrides)
            : await commitOverrides(nextOverrides)
          if (!committed) throw new Error('시간표 변경을 저장하지 못했어.')
          applied.forEach((item) => saved.push({ item, id: `${item.date}-${item.period}` }))
          if (!movingClass) recordClassActivities(profile, activities)
            .catch((error) => console.error('AI timetable attribution save failed:', error))
        } catch (error) {
          applied.forEach((item) => failed.push({ item, message: error?.message || '시간표 저장 실패' }))
        }
      }
    }

    return { saved, failed }
  }

  useEffect(() => {
    if (navigator.onLine === false) return
    const pruned = pruneExpiredOverrides(sharedOverrides, now)
    if (JSON.stringify(pruned) === JSON.stringify(sharedOverrides)) return
    commitOverrides(pruned)
  }, [now, sharedOverrides, commitOverrides])

  useEffect(() => {
    const movingClass = Number(profile?.classNumber) >= 7 && Number(profile?.classNumber) <= 15
    if (!movingClass || navigator.onLine === false) return
    const pruned = pruneExpiredOverrides(personalOverrides, now)
    if (JSON.stringify(pruned) === JSON.stringify(personalOverrides)) return
    commitPersonalOverrides(pruned)
  }, [now, profile?.classNumber, personalOverrides, commitPersonalOverrides])

  function navigateHomeSignal(target) {
    if (target === 'class') {
      openClassRoster()
      return
    }
    if (target === 'board') {
      setClassSection('board')
      changeTab('class')
      return
    }
    if (target === 'timetable') {
      setClassSection('timetable')
      changeTab('class')
      return
    }
    if (target === 'study') {
      changeTab('study')
      return
    }
    if (target === 'reminder') {
      setScheduleSection('todo')
      changeTab('schedule')
      return
    }
    if (target === 'academic') {
      setScheduleSection('academic')
      changeTab('schedule')
      return
    }
    if (target === 'meal') {
      setScheduleSection('meal')
      changeTab('schedule')
    }
  }

  const content = {
    home: (
      <Home
        profile={profile}
        onNavigate={navigateHomeSignal}
        name={name}
        now={now}
        weeklySchedule={weeklySchedule}
        overrides={overrides}
        schoolData={schoolData}
        todoData={todoData}
        presence={presence}
        academicData={academicData}
        launchSurfaceRef={launchHomeSurfaceRef}
        onSignalsReadyChange={setHomeSignalsReady}
        onOpenAI={() => setAiOpen(true)}
      />
    ),
    todo: <TodoPage now={now} todoData={todoData} requireOnline={requireOnline} />,
    timetable: (
      <TimetablePage
        now={now}
        weeklySchedule={weeklySchedule}
        overrides={overrides}
        sharedWeeklySchedule={sharedWeeklySchedule}
        sharedOverrides={sharedOverrides}
        personalWeeklySchedule={personalWeeklySchedule}
        personalOverrides={personalOverrides}
        onSaveWeekly={commitWeeklySchedule}
        onSaveOverrides={commitOverrides}
        onSavePersonalWeekly={commitPersonalWeeklySchedule}
        onSavePersonalOverrides={commitPersonalOverrides}
        activity={activity}
        profile={profile}
        schoolData={schoolData}
        requireOnline={requireOnline}
      />
    ),
    meal: <Stage3MealPage schoolData={schoolData} />,
    academic: <SharedAcademicPage now={now} schoolData={schoolData} academicData={academicData} requireOnline={requireOnline} />,
  }

  function changeTab(nextTab) {
    if (nextTab === activeTabRef.current) return
    const nextIndex = tabs.findIndex((tab) => tab.id === nextTab)
    if (nextIndex < 0) return
    const previousIndex = activeIndexRef.current
    activeTabRef.current = nextTab
    activeIndexRef.current = nextIndex
    setContentDirection(nextIndex > previousIndex ? 1 : -1)
    setActiveTab(nextTab)
  }

  return (
    <div className="app-shell">
      <main
        className={`app-content tab-${activeTab}`}
        key={activeTab}
        style={{ '--content-enter-x': `${contentDirection * 16}px` }}
      >
        {content[activeTab]}
      </main>
      <nav
        ref={navRef}
        className="bottom-nav"
        style={{ '--indicator-x': `${activeIndex * 100}%`, '--nav-count': tabs.length }}
        aria-label="주요 메뉴"
      >
        <span ref={indicatorRef} className="nav-indicator" aria-hidden="true" />
        {tabs.map((tab, index) => (
          <button
            ref={(node) => { buttonRefs.current[index] = node }}
            key={tab.id}
            type="button"
            className={`nav-button ${activeTab === tab.id ? 'active' : ''}`}
            onPointerDown={(event) => {
              if (event.pointerType !== 'mouse') changeTab(tab.id)
            }}
            onClick={() => changeTab(tab.id)}
            aria-current={activeTab === tab.id ? 'page' : undefined}
          >
            <Icon type={tab.id} />
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>
      <SchoolAISheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        now={now}
        context={aiContext}
        conflictContext={aiConflictContext}
        onImportItems={importAIItems}
        requireOnline={requireOnline}
      />
      <OfflineToast toast={toast} />
    </div>
  )
}

function App() {
  const [profile, setProfile] = useState(() => {
    prepareClientDataGeneration()
    return readStudentProfile()
  })
  const [installDone, setInstallDone] = useState(() => localStorage.getItem(INSTALL_DONE_KEY) === 'true')
  const standalone = isStandalone()
  const appEntryAllowed = standalone || isLocalDesignPreview({
    isDevelopment: import.meta.env.DEV,
    hostname: window.location.hostname,
  })
  const legacyName = localStorage.getItem(USER_NAME_KEY) || ''
  const appShellOwnsLaunch = appEntryAllowed && installDone && Boolean(profile)

  useEffect(() => {
    window.__shubLaunch?.progress?.(.86)
    if (appShellOwnsLaunch) return undefined

    let secondFrame = null
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        window.__shubLaunch?.ready?.({ settleMs: 120 })
      })
    })

    return () => {
      window.cancelAnimationFrame(firstFrame)
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame)
    }
  }, [appShellOwnsLaunch])

  function completeInstallGuide() {
    if (!isStandalone()) return
    localStorage.setItem(INSTALL_DONE_KEY, 'true')
    setInstallDone(true)
  }

  function saveProfile(nextProfile) {
    const saved = saveStudentProfile(nextProfile)
    if (!saved) return
    localStorage.setItem(USER_NAME_KEY, saved.name)
    setProfile(saved)
  }

  if (!appEntryAllowed || !installDone) {
    return <InstallGuide standalone={standalone} onDone={completeInstallGuide} />
  }
  if (!profile) return <StudentSetup initialName={legacyName} onSave={saveProfile} />
  return <AppShell profile={profile} />
}

let mainRoot = null
let serviceWorkerRegistrationStarted = false

function registerMainServiceWorker() {
  if (serviceWorkerRegistrationStarted || !('serviceWorker' in navigator)) return
  serviceWorkerRegistrationStarted = true

  const register = () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      updateViaCache: 'none',
    }).then((registration) => {
      window.setTimeout(() => {
        registration?.update?.().catch(() => {})
      }, 5000)
    }).catch(() => {
      // The app still works online even if service worker registration fails.
    })
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

export function mountMainApp() {
  if (mainRoot) return mainRoot

  installThemePreferenceSync()
  registerMainServiceWorker()

  mainRoot = createRoot(document.getElementById('root'))
  mainRoot.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
  return mainRoot
}
