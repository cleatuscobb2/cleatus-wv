# Flights between two photos

A flight is a three-second clip that AI makes from two of a trip's photographs: it starts on the
first and ends on the second, and what lies between them is made up. The reel maker offers it as
**Fly**, and the trip's page says that AI made it.

Use it for landscapes, one or two in a trip. Never for a photo with people in it: AI changes faces.

1. **Buy one** (60 cents; ask Andy first, every time). Only the two pictures and the words are sent.
   Without `--spend` it says what it would do and sends nothing.

       npx vercel env pull                 # the sign-in it uses lasts about 12 hours
       npm install --no-save ai@7.1.23     # not a part of the site
       node --env-file=.env.local scripts/flight/buy.mjs <from.jpg> <to.jpg> <out.mp4> "<the way the camera goes>"

   Words that worked: "The camera dives forward over the green valley and its scattered houses, skims
   the treetops, follows the slope of the hills and swoops round to arrive over a wide hillside of
   curved rice terraces." Say how it goes from what is in the first photo to what is in the second.

2. **Watch it.** Look for things that melt, buildings that were never there, and mist.

3. **Put it in the trip.** Free, and nothing is sent anywhere. Needs Python with OpenCV, and ffmpeg.

       node --experimental-strip-types scripts/flight/add.ts <trip> <out.mp4> </photos/…/from.jpg> </photos/…/to.jpg>

   In Git Bash put `MSYS_NO_PATHCONV=1` before it, or the two photos' addresses are rewritten.
   It finds where the clip lies on each photo, brings it to three seconds at an even pace, and writes
   `assets/video/flights/<trip>/NN.mp4.p01` and a line in `src/content/flights/<trip>.json`. Commit both.
