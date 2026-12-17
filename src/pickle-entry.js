// This path skips only the install guide, not device detection or student setup.
const path = `${import.meta.env.BASE_URL}pickle`
export const isPickleEntry = window.location.pathname === path || window.location.pathname === `${path}/`
