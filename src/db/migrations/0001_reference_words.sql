-- The words of noreypodcast.vercel.app (owner's request, 15 Dec 2026), put into the live site text.
-- Every statement changes one field only while it still holds the old default word for word, so
-- anything already edited in the admin is left as it is. On an empty database nothing matches and
-- the seed adds the new defaults instead.
UPDATE "packages" SET "name" = 'Hubi', "updated_at" = now() WHERE "slug" = 'hubii' AND "name" = 'Hubii';
--> statement-breakpoint
UPDATE "packages" SET "episode_min_min" = 90, "episode_max_min" = 120, "updated_at" = now() WHERE "slug" = 'labata' AND "episode_min_min" = 60 AND "episode_max_min" = 90;
--> statement-breakpoint
UPDATE "packages" SET "line" = 'A complete production, with a personalized intro and outro and your guests'' names.', "updated_at" = now() WHERE "slug" = 'labata' AND "line" = 'A complete production, with moving shots.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{metaDescription}', to_jsonb('A wedding beyond the wedding: a wedding podcast with the voices, memories and laughter of your favorite people. Addis Ababa.'::text)), "updated_at" = now() WHERE "key" = 'site' AND "value" #>> '{metaDescription}' = 'A podcast recorded at your wedding, starring the people who love you. Addis Ababa.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('A Wedding Beyond the Wedding.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{title}' = 'Norey Wedding Podcast';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{tag}', to_jsonb('The art of wedding storytelling.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{tag}' = 'In their words.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{intro}', to_jsonb('Every wedding holds stories worth telling. We bring together the voices, memories, laughter and emotions of your favorite people.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{intro}' = 'We record a podcast at your wedding, starring the people who love you most.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,0,title}', to_jsonb('Untold stories behind the couple.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,0,title}' = 'Her mize goes first.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,0,body}', to_jsonb('The love stories, funny memories and unexpected moments, told by the people closest to you.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,0,body}' = 'We sit the bride''s closest friend down and ask how it all began. She remembers everything.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,1,title}', to_jsonb('Childhood stories and friendship moments.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,1,title}' = 'Then his mize tells it his way.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,1,body}', to_jsonb('Fun, spontaneous and heartfelt conversations with the bride and groom''s closest people.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,1,body}' = 'Same story, from the other chair, with a few things she left out.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,2,title}', to_jsonb('A unique podcast setup, at your venue.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,2,title}' = 'Two chairs. Two mics. Right at your venue.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,2,body}', to_jsonb('We bring a unique podcast setup to your wedding venue and invite the people who know you best to share their stories.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,2,body}' = 'We bring the studio to the wedding: lights, cameras and sound, set up beside the celebration.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,3,title}', to_jsonb('Stories, beautifully kept.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,3,title}' = 'Yours to keep, in their words.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{shots,3,body}', to_jsonb('A beautifully edited wedding podcast episode capturing the most memorable conversations.'::text)), "updated_at" = now() WHERE "key" = 'hero' AND "value" #>> '{shots,3,body}' = 'An edited episode and short clips, ready to share with everyone who loves you.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{text}', to_jsonb('Every wedding holds stories worth telling.'::text)), "updated_at" = now() WHERE "key" = 'expand' AND "value" #>> '{text}' = 'Your wedding, told by the people who love you.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{first}', to_jsonb('A wedding is more than a celebration.'::text)), "updated_at" = now() WHERE "key" = 'claim' AND "value" #>> '{first}' = 'Photos keep how the day looked.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{second}', to_jsonb('It''s a collection of stories.'::text)), "updated_at" = now() WHERE "key" = 'claim' AND "value" #>> '{second}' = 'Norey keeps what your people said.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{sub}', to_jsonb('The bride and groom''s closest people. You choose them, we bring the questions.'::text)), "updated_at" = now() WHERE "key" = 'people' AND "value" #>> '{sub}' = 'You choose them. We bring the questions.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('The experience.'::text)), "updated_at" = now() WHERE "key" = 'how' AND "value" #>> '{title}' = 'Easy for you. Unforgettable for them.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{steps,1,body}', to_jsonb('We bring a unique podcast setup to your venue, ready before guests arrive.'::text)), "updated_at" = now() WHERE "key" = 'how' AND "value" #>> '{steps,1,body}' = 'Cameras and studio microphones in a quiet corner, ready before guests arrive.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{steps,2,body}', to_jsonb('{recordingRange} of fun, spontaneous and heartfelt conversation.'::text)), "updated_at" = now() WHERE "key" = 'how' AND "value" #>> '{steps,2,body}' = '{recordingRange} of easy, unscripted conversation.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{steps,3,body}', to_jsonb('A professionally produced episode, short clips and the full recordings.'::text)), "updated_at" = now() WHERE "key" = 'how' AND "value" #>> '{steps,3,body}' = 'Your episode, short clips and the full recordings.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{eyebrow}', to_jsonb('What we deliver'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{eyebrow}' = 'What you keep';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('Stories, beautifully kept.'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{title}' = 'Long after the flowers are gone.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{episode,body}', to_jsonb('A beautifully edited wedding podcast episode capturing the most memorable conversations.'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{episode,body}' = 'Every conversation, edited into one film.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{sound,title}', to_jsonb('Audio & video'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{sound,title}' = 'Studio sound';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{sound,body}', to_jsonb('High-quality recording, professional editing and polished visual presentation.'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{sound,body}' = 'Professional microphones on every voice.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{gallery,body}', to_jsonb('A private branded digital gallery for family near and far.'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{gallery,body}' = 'One link for family near and far.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{drive,body}', to_jsonb('Memories to keep forever. {namesPackages} arrives on a flash drive made for the two of you.'::text)), "updated_at" = now() WHERE "key" = 'keep' AND "value" #>> '{drive,body}' = '{namesPackages} arrives on a flash drive made for the two of you.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{eyebrow}', to_jsonb('Pricing'::text)), "updated_at" = now() WHERE "key" = 'packagesSection' AND "value" #>> '{eyebrow}' = 'Packages';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('Our packages.'::text)), "updated_at" = now() WHERE "key" = 'packagesSection' AND "value" #>> '{title}' = 'Pick your story.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{eyebrow}', to_jsonb('Why collaborate with us'::text)), "updated_at" = now() WHERE "key" = 'planners' AND "value" #>> '{eyebrow}' = 'For wedding planners';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('Make every wedding a story worth telling.'::text)), "updated_at" = now() WHERE "key" = 'planners' AND "value" #>> '{title}' = 'Give your couples something new.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{sub}', to_jsonb('Add a unique entertainment experience to the weddings you plan.'::text)), "updated_at" = now() WHERE "key" = 'planners' AND "value" #>> '{sub}' = 'A storytelling moment for your weddings, and clips that show off your work.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{perks}', '[{"lead":"Memories couples keep.","rest":"Give couples a meaningful collection of memories."},{"lead":"Content worth sharing.","rest":"Create engaging social media content from every wedding."},{"lead":"Your work, shown.","rest":"Showcase the creativity and effort behind each wedding."},{"lead":"Guests become part of it.","rest":"Give guests an opportunity to become part of something memorable."}]'::jsonb), "updated_at" = now() WHERE "key" = 'planners' AND "value" #> '{perks}' = '[{"lead":"Something new for your couples.","rest":"A part of the day no other wedding has."},{"lead":"Clips that show your work.","rest":"Shareable films from the weddings you planned."},{"lead":"Guests become part of it.","rest":"Families and friends join in, not just watch."}]'::jsonb;
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{button}', to_jsonb('Let''s collaborate'::text)), "updated_at" = now() WHERE "key" = 'planners' AND "value" #>> '{button}' = 'Work with us';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{title}', to_jsonb('Let''s make every wedding a story worth telling.'::text)), "updated_at" = now() WHERE "key" = 'final' AND "value" #>> '{title}' = 'Let''s make your wedding a story worth telling.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{body}', to_jsonb('The best memories aren''t always captured in photographs. Some are found in the stories people tell.'::text)), "updated_at" = now() WHERE "key" = 'final' AND "value" #>> '{body}' = 'The wedding lasts a day. The stories deserve to last forever.';
--> statement-breakpoint
UPDATE "content" SET "value" = jsonb_set("value", '{note}', to_jsonb('Because the wedding may last a day, but the stories deserve to last forever. Prices are in Ethiopian birr; additional coverage is available on request.'::text)), "updated_at" = now() WHERE "key" = 'footer' AND "value" #>> '{note}' = 'Prices are in Ethiopian birr. Additional coverage is available on request. Some photos are stand-ins until our own wedding photos are added.';
