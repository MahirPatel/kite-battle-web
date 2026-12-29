Optional real recordings for the kite mockup
=============================================

The mockup generates every sound in the browser. To use your own recording,
put a file here with one of these exact names, then add its short name
(kaipoche, lapet, cheer, music or crowd) to RECORDED at the top of js/audio.js.
Only listed files are fetched, because asking for a missing file uses up part
of Cloudflare's free daily requests. MP3 or any format the browser can play,
renamed to .mp3, works.

  kai-po-che.mp3   A person shouting "Kai po che!" (played when you cut a kite)
  lapet.mp3        A person shouting "Lapet!" (played when your kite is cut)
  cheer.mp3        A short rooftop crowd cheer, 2 to 3 seconds
  music-loop.mp3   Background terrace music that loops (replaces the generated dhol)
  crowd-loop.mp3   Background rooftop crowd ambience that loops

Tips
- Keep loops seamless (the end flows into the start).
- Use only your own recordings or royalty-free audio. Film songs need a licence.
- Until a shout file is added, the browser's built-in voice says the words
  (Gujarati or Hindi voice if the computer has one).
- Files load only when the page is opened through the web server
  (http://localhost/kite/mockup.html), not by double-clicking the file.
