# EMERG2R7F1

Follow-up to EMERG2 r7 (5d8bee2d). Alfred found that at 360 px the 44 px minimum width of button.consume-day widened all three kid pages to 370 px.
At viewport widths up to 380 px, only under html[data-emerg2-phone="1"], the day buttons now have min-width 40 px. Wider screens keep 44 px. Height stays unchanged.

- scripts/qa/emerg2_phone_strip.py checks body and documentElement scroll widths against innerWidth at 360/390/430 for all three kids, plus day-button size and day-label fit.
- Mutant: python3 scripts/qa/emerg2_day_width_mutant.py restores 44 px and must fail at 360 px for all three kids.
- Release stamp remains EMERG2R7 until freeze onto main after r7 is installed.
- Browser verification is deferred while Atlas installs r7.
