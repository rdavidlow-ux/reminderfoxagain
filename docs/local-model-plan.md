# Plan: an optional local language model

Not built yet. 0.9.10 has the suggestions from new email, read by fixed rules (`src/host/suggest.js`); a model running on the
person's own computer can later read the emails those rules don't understand.

**Base system:** 16 GB of memory and a graphics card with 8 GB of memory of its own.

| Model (through Ollama) | Size | Use |
|---|---|---|
| Qwen3.5 4B | about 3.3 GB | The default: fits with plenty of room, also beside other programs |
| Qwen3.5 9B | about 6.6 GB | To compare with it: just fits, with room for about 8,000 tokens of text |

**What it may do.** It gives the same as `suggestionOf()`: a kind, a title, and the words of the email with the date in them.
The app checks that those words are in the email and works out the date itself. It has no other abilities: it can't save, send,
delete or open anything, and each suggestion waits for Add, Edit or Ignore as now.

**Rules.** Off at first. Only an address on the same computer. Only for emails without a suggestion that aren't newsletters or
automatic. In the background, one at a time; no alarm ever waits for it.

**Before it is built in for good:** 50 to 100 real emails, kept on the person's computer, on which it has to do clearly better
than the rules alone.
