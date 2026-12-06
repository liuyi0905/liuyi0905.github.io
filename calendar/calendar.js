const todayLabel = document.getElementById('today')
const title = document.getElementById('month-title')
const days = document.getElementById('days')
const current = document.getElementById('current')
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'full' })
const monthFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' })
const start = new Date()
let month = new Date(start.getFullYear(), start.getMonth(), 1)

function renderCalendar() {
  const today = new Date()
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const isCurrentMonth = year === today.getFullYear() && monthIndex === today.getMonth()
  todayLabel.textContent = dateFormat.format(today)
  todayLabel.dateTime = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
  title.textContent = monthFormat.format(month)
  current.disabled = isCurrentMonth

  const firstDay = (month.getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const weeks = document.createDocumentFragment()
  for (let week = 0; week < Math.ceil((firstDay + daysInMonth) / 7); week++) {
    const row = document.createElement('tr')
    for (let weekday = 0; weekday < 7; weekday++) {
      const cell = document.createElement('td')
      const day = week * 7 + weekday - firstDay + 1
      if (day > 0 && day <= daysInMonth) {
        const number = document.createElement('span')
        number.textContent = day
        if (isCurrentMonth && today.getDate() === day) {
          cell.setAttribute('aria-current', 'date')
          cell.setAttribute('aria-label', day + '日，今天')
        }
        cell.append(number)
      }
      row.append(cell)
    }
    weeks.append(row)
  }
  days.replaceChildren(weeks)
}

function changeMonth(offset) {
  month = new Date(month.getFullYear(), month.getMonth() + offset, 1)
  renderCalendar()
}

document.getElementById('previous').addEventListener('click', () => changeMonth(-1))
document.getElementById('next').addEventListener('click', () => changeMonth(1))
current.addEventListener('click', () => {
  const today = new Date()
  month = new Date(today.getFullYear(), today.getMonth(), 1)
  renderCalendar()
})
window.addEventListener('focus', renderCalendar)
renderCalendar()
todayLabel.hidden = false
title.closest('section').hidden = false
