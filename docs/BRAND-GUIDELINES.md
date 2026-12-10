# TLC Holidays brand and interface guide

A traveller should recognise TLC from the red wordmark, warm paper surfaces and clear destination photography. Use garnet for the action a traveller can take next. Give the itinerary, price and place names the most visual space.

## Identity and colour

Use the original horizontal logo at its natural aspect ratio on a white or ivory area. Allow clear space of at least half the visible mark height on all sides when placing it in new layouts. At small sizes use the dedicated square compass artwork for install icons. Keep the wordmark upright and preserve the red in the artwork. Place a solid surface behind a logo over a busy photograph.

| Role | Colour | Application |
| --- | --- | --- |
| Canvas | Ivory · #FAF7F4 | Page background and Tara thread |
| Surface | White · #FFFFFF | Forms, navigation and cards |
| Sand | #F2E9DD | Introductory search and editorial sections |
| Ink | #29242C | Headings and primary text |
| Secondary | #655B61 | Descriptions and supporting information |
| Divider | #DED6D2 | Group boundaries and quiet card edges |
| Garnet | #982E44 | Primary action, focus and interactive emphasis |
| Deep garnet / blush | #742338 / #F6E9E9 | Selected items, removable filters and secondary actions |
| Night | #362630 | Dark framing and photographic overlays |

Ink on ivory has 14.2:1 contrast, secondary text on ivory 6.1:1, white on garnet 7.5:1, and deep garnet on blush 8.7:1. Use these pairs for small text. Indicate errors, selection and availability with text or an icon as well as colour. Keep prices, verification dates and availability readable over a solid background.

## Type, imagery and layout

Use Fraunces for destination and discovery headlines, and Manrope for navigation, controls, trip details, Tara and staff tools. Use sentence case. Keep price digits aligned in comparisons. Begin spacing on a 4px scale, using 8px between closely related controls, 16px within groups and 24–32px between sections. Use 12–16px corners on controls and up to 24px on photographic cards. Reserve pills for concise filters and status labels.

Use licensed destination imagery with a recognisable subject and a crop that works in portrait. Describe the location in alternative text when the image contributes information. A route, duration and action should remain readable with images disabled.

## Navigation, search and Tara

- **Phone and installed app.** Use the labelled Home, Search, Saved and Tara dock on public pages. Keep labels visible while scrolling and reserve space for the system gesture area. The planner and signed-in workspaces have their own task navigation.
- **Tour search.** Lead with a destination or tour query. Put duration, style, destination and sort in a disclosure on narrower screens. Keep the query when applying filters and make each active filter removable from the results. URL parameters carry the search through refresh and browser Back. Prioritise the tour name, route and duration on cards.
- **Desktop.** Expose filters alongside results when space permits. Tara opens as a companion panel so travellers retain their place. Use the same labels and action colours across widths.
- **Conversation.** On phones Tara uses the available screen, with a separately scrolling history and a composer above the keyboard. Restore focus to the trigger on close. Ask one material question at a time. Identify estimated costs and show what is already committed before suggesting spending.
- **Motion.** Use a 120ms press response and a 160ms colour or disclosure transition. Preserve the final selected state when reduced motion is enabled. Support keyboard focus throughout and leave clearance around persistent navigation.

## Implementation

Add shared colours in `apps/web/src/app/styles/01-tokens.css`. The shared screen styles in `alpine-theme.css` and the planner and assistant styles in `tara-design.css` consume those variables. Keep the manifest, browser theme colour, offline page and square app artwork in step when changing the palette. Review compact phones, tablet widths, desktop, keyboard navigation and reduced motion before releasing a shared component.

For responsive reviews, check whether the layout still makes sense when available space and input method change. For keyboard reviews, tab through the last result and the composer with persistent controls visible. [Chrome guidance on adapting to the form factor](https://developer.chrome.com/docs/modern-web-guidance/guides/user-experience/form-factor-adaptation) · [W3C guidance on unobscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum)
