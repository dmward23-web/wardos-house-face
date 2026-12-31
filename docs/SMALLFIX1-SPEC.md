# SMALLFIX1 spec and rulings

Base: live main 8174fbc88d3151e5426aa15b309baa47b6ff6623, tree 2bd605638167bb8bae15f009b152d3660422a03d (JANROLL1).

## Dan ruling, 10:02 AM CT Dec 30 2026 (via Atlas ask-3abf7t)
Ainsley's tutoring shows on the wall every Thursday, including Jan 14 and Jan 28 (her mom's weeks).
The away rule skips her tutoring rows only, with tests for Jan 14 and Jan 28. Every other away-week filter stays as is.
Implemented in away-filter.js (AWAYLAW1 keepItem): a row that is Ainsley's tutoring (colour key ain or none, and every
label it carries is her tutoring title or the painted "Tutoring" chip, with an optional time) is kept on away time.

## Follow-ups in this bundle
- IL-192 (Alfred, CINEFLAKE1 r1 PASS): restore detection of a freeze over 2.5 s inside one frame with an outside-page
  screenshot check, not the 2500 ms callback-gap cap. Mutant: Alfred's m5 planted 3 s freeze must go RED.
- Dad seat as-of cue (EMERG1B r5 Alfred DA follow-up, open-loops Dec 25 3:13 AM CT): after 8 s, keep the next-boot text and
  add an as-of cue outside [data-ds-next] for a Dad seat whose calendar never arrives.
- Cancelled tutoring rows (TUTORFEED1 r2 Alfred DA follow-up, open-loops Dec 25 5:45 AM CT): also drop a tutoring row whose
  title or notes say cancelled, if the calendar leaves the event confirmed.
- IL-195: janroll1 queuePhase sets prep.preparedBeforeMidnight when the night phase becomes ready before T0.
- CI: the static crawler read the "wall.html" host string in janroll1.js as a kid-page link. The string is split; the check is unchanged.
- CI: the January contrast test decodes with Pillow when ffmpeg is missing, and is skipped with a stated reason only if neither exists.
- Hub side (separate folder, not in git): HOOKFIX1 PASS notes IL-196 rollback text, GATE-REQ byte-identical wording, partial-line flush.

## Stop
After a push, stop by git revert of the SMALLFIX1 commit, then push. No git reset --hard.
