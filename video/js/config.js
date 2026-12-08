/* Switch Video: the video sections on the "Pick a video" page.

   Each section has a title and a list of videos. Each video needs:
     link:  the YouTube link (from Share, then Copy link). A bare video ID works too.
     title: the name shown on the card (and read aloud when scanning).
   Optional:
     by:    who reads it, shown as "Read by ..." under the title.
     start: where to start, like "0:30" (also taken from a ?t= in the link).

   The cards show YouTube's own picture for each video, in this order. To add a section, copy a
   whole { title: ..., videos: [...] } block and put a comma between the blocks.

   Read Alouds: from Storyline Online (storylineonline.net), the SAG-AFTRA Foundation's free
   library of picture books read by actors, made for classrooms and homes. The videos play from
   their own YouTube channel; nothing is copied to this site. */
window.SWITCH_VIDEO_CONFIG = {
  sections: [
    {
      title: "Read Alouds",
      videos: [
        { link: "https://www.youtube.com/watch?v=7j0OY3236jw", title: "Harry the Dirty Dog", by: "Betty White" },
        { link: "https://www.youtube.com/watch?v=r9mryuEKkKc", title: "The Rainbow Fish", by: "Ernest Borgnine" },
        { link: "https://www.youtube.com/watch?v=VLRIvyWUzxs", title: "Stellaluna", by: "Pamela Reed" },
        { link: "https://www.youtube.com/watch?v=lgZRMptA0Lk", title: "Clark the Shark", by: "Chris Pine" },
        { link: "https://www.youtube.com/watch?v=cKaQXmRvpvw", title: "A Bad Case of Stripes", by: "Sean Astin" },
        { link: "https://www.youtube.com/watch?v=cutROw_NJvE", title: "A Tale of Two Beasts", by: "Sarah Silverman" }
      ]
    },
    {
      title: "Transportation",
      videos: [
        { link: "https://www.youtube.com/watch?v=u7oXaOqQDRU", title: "Toronto streetcars" },
        { link: "https://www.youtube.com/watch?v=xc54AJGl7l8", title: "Streetcars at Queens Quay" },
        { link: "https://www.youtube.com/watch?v=Nh4h71U2ixY", title: "Subway trains at the station" },
        { link: "https://www.youtube.com/watch?v=LvwB2-T9cNY", title: "Big trains" },
        { link: "https://www.youtube.com/watch?v=_ErdYT3yeyk", title: "Freight trains in a tunnel" },
        { link: "https://www.youtube.com/watch?v=Qz0ZjXaWOfc", title: "Toronto buses" },
        { link: "https://www.youtube.com/watch?v=fwi9QT7VvPg", title: "New electric buses" },
        { link: "https://www.youtube.com/watch?v=0CdOCilT44g", title: "Diggers at work" },
        { link: "https://www.youtube.com/watch?v=DwsHy8t-kCs", title: "Excavator digging" },
        { link: "https://www.youtube.com/watch?v=l-id93otsQA", title: "Busy construction site" },
        { link: "https://www.youtube.com/watch?v=Ja0Dtf5p_vw", title: "Dump truck and bulldozer" },
        { link: "https://www.youtube.com/watch?v=BhtKw90ZWjQ", title: "Crane truck at work" }
      ]
    }
  ]
};
