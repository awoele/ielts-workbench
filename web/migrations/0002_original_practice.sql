CREATE TABLE practice_sets (
  set_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision > 0),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  exam_variant TEXT NOT NULL CHECK (exam_variant = 'academic'),
  skill TEXT NOT NULL CHECK (skill = 'reading'),
  source_class TEXT NOT NULL CHECK (source_class = 'synthetic'),
  public_label TEXT NOT NULL CHECK (public_label = 'ORIGINAL PRACTICE'),
  instructions TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  task_types_json TEXT NOT NULL CHECK (json_valid(task_types_json)),
  passage_json TEXT NOT NULL CHECK (json_valid(passage_json)),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  created_at TEXT NOT NULL,
  published_at TEXT
);

CREATE TABLE practice_questions (
  question_id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES practice_sets(set_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position > 0),
  task_type TEXT NOT NULL CHECK (
    task_type IN ('multiple_choice', 'true_false_not_given', 'sentence_completion')
  ),
  question_type TEXT NOT NULL CHECK (
    question_type IN ('single_choice', 'true_false_not_given', 'gap_fill')
  ),
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL CHECK (json_valid(options_json)),
  answer_limit TEXT,
  answer_key_json TEXT NOT NULL CHECK (json_valid(answer_key_json)),
  explanation TEXT NOT NULL,
  evidence TEXT NOT NULL,
  UNIQUE (set_id, position)
);

CREATE INDEX practice_questions_set_idx
  ON practice_questions(set_id, position);

CREATE TABLE authenticated_rate_limits (
  subject_hash TEXT NOT NULL,
  scope TEXT NOT NULL,
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (subject_hash, scope)
);

INSERT INTO practice_sets (
  set_id, revision, slug, title, description, exam_variant, skill,
  source_class, public_label, instructions, duration_seconds, question_count,
  task_types_json, passage_json, status, created_at, published_at
) VALUES (
  'original-reading-pocket-wetlands-v1',
  1,
  'cooling-the-block',
  'Cooling the Block',
  'An original Academic Reading mini set about how researchers evaluate small urban wetlands.',
  'academic',
  'reading',
  'synthetic',
  'ORIGINAL PRACTICE',
  'Read the passage and answer Questions 1-12. For Questions 1-4, choose the correct letter A, B, C or D. For Questions 5-9, choose TRUE if the statement agrees with the passage, FALSE if it contradicts the passage, or NOT GIVEN if the passage does not say. For Questions 10-12, complete each sentence with words from the passage and obey the word limit shown. This is original practice written for IELTS Workbench. It is not an official IELTS paper and does not produce an official score.',
  1200,
  12,
  '["multiple_choice","true_false_not_given","sentence_completion"]',
  '{"title":"Cooling the Block: What Pocket Wetlands Can and Cannot Do","sections":[{"section_label":"A","text":"When the city of Bellwether redeveloped a former freight yard, it replaced two small parking areas with shallow planted basins known as pocket wetlands. Their stated purpose was practical: to hold storm water during intense summer rain and release it slowly into the drainage system. Within a year, however, nearby residents began describing the courtyards as cooler places to walk in the evening. A university team was asked to investigate whether such small landscapes could measurably reduce heat, or whether the change was mainly a matter of perception."},{"section_label":"B","text":"The simplest explanation was evaporation. When water evaporates, it uses heat from its surroundings, but the process is strongly affected by humidity and wind. Moist air can accept less additional water vapour, while still air limits the movement of newly cooled air. Plants add further effects: their leaves shade dark paving, and their stems alter the way air moves close to the ground. To separate these influences, the researchers compared three wetland courtyards with three paved courtyards of similar building height, traffic level and tree cover. The matching could not create laboratory conditions, but it reduced several obvious differences between sites."},{"section_label":"C","text":"Fixed weather stations recorded air temperature, humidity and wind speed every minute. In addition, trained volunteers followed the same routes at 16:00 and 21:00 with handheld infrared sensors. These instruments recorded surface temperatures rather than the temperature of the air, a distinction the training emphasized. Residents also completed short comfort diaries. The team treated the diaries as evidence of experience, not as substitutes for physical measurements, because expectations and changes in seating could influence how a place felt."},{"section_label":"D","text":"The results were uneven but informative. At 16:00, shaded surfaces beside the wetlands were as much as seven degrees Celsius cooler than exposed paving, while the difference in air temperature was much smaller, ranging from 0.6 to 1.1 degrees. At 21:00, the paved courtyards continued releasing stored heat and the air-temperature gap remained detectable. One wetland produced only a weak effect during periods of high humidity, especially when surrounding walls blocked the breeze. The researchers therefore rejected the idea that vegetation alone explained every temperature change; water depth, shade and air movement interacted."},{"section_label":"E","text":"Design and maintenance created a second set of lessons. Raised timber walks had been installed to prevent soil compaction around the basins. Yet where a path did not follow the most direct route, frequent visitors created informal shortcuts and damaged young reeds. Maintenance teams deliberately retained some leaf litter as shelter for insects, but several residents interpreted it as neglect. After public workshops, the city moved one bench, clarified the ecological purpose of the litter on small signs, and reinforced the busiest edge of a path."},{"section_label":"F","text":"People spent an average of eleven minutes longer in the redesigned courtyards, although the researchers warned that this was not conclusive proof of improved thermal comfort: the project had also added seating and changed walking routes. Their final report presented pocket wetlands as useful parts of a wider cooling network, not as replacements for street trees, insulated buildings or lower waste-heat emissions. The strongest case for them was multifunctional. A well-sited basin could store rain, provide shade and habitat, and make a walking route calmer. Future projects, the report argued, should publish weak and null effects as carefully as successful ones, while monitoring humidity and pedestrian behaviour alongside temperature."}]}',
  'published',
  '2026-07-22T00:00:00.000Z',
  '2026-07-22T00:00:00.000Z'
);

INSERT INTO practice_questions (
  question_id, set_id, position, task_type, question_type, prompt,
  options_json, answer_limit, answer_key_json, explanation, evidence
) VALUES
  ('original-reading-pocket-wetlands-v1-q01','original-reading-pocket-wetlands-v1',1,'multiple_choice','single_choice','What was the university team primarily asked to determine?','[{"value":"A","label":"Whether freight yards should be converted into housing"},{"value":"B","label":"Whether small wetlands produced a measurable cooling effect"},{"value":"C","label":"Why residents preferred evening rather than afternoon walks"},{"value":"D","label":"How much a citywide drainage replacement would cost"}]',NULL,'{"accepted":["B"],"normalization":"choice"}','The investigation tested whether the small landscapes measurably reduced heat rather than only changing perception.','Section A: the team investigated whether the landscapes could measurably reduce heat or whether the change was mainly perceptual.'),
  ('original-reading-pocket-wetlands-v1-q02','original-reading-pocket-wetlands-v1',2,'multiple_choice','single_choice','Why did the researchers match wetland and paved courtyards?','[{"value":"A","label":"To make every courtyard the same size"},{"value":"B","label":"To recreate laboratory conditions outdoors"},{"value":"C","label":"To reduce obvious differences unrelated to the wetlands"},{"value":"D","label":"To ensure that each site had identical numbers of visitors"}]',NULL,'{"accepted":["C"],"normalization":"choice"}','Matching sites reduced several alternative explanations, although it did not create full experimental control.','Section B: similar height, traffic and tree cover reduced several obvious differences between sites.'),
  ('original-reading-pocket-wetlands-v1-q03','original-reading-pocket-wetlands-v1',3,'multiple_choice','single_choice','What distinction was emphasized during volunteer training?','[{"value":"A","label":"Infrared sensors measured surfaces, not the surrounding air"},{"value":"B","label":"Evening readings were more accurate than afternoon readings"},{"value":"C","label":"Comfort diaries were more reliable than weather stations"},{"value":"D","label":"Fixed sensors measured only humidity and wind"}]',NULL,'{"accepted":["A"],"normalization":"choice"}','The volunteers needed to avoid treating a surface-temperature reading as an air-temperature reading.','Section C: the infrared instruments recorded surface temperatures rather than air temperature.'),
  ('original-reading-pocket-wetlands-v1-q04','original-reading-pocket-wetlands-v1',4,'multiple_choice','single_choice','What best explains the weakest cooling result?','[{"value":"A","label":"The basin contained too much leaf litter"},{"value":"B","label":"Volunteers visited the site at the wrong time"},{"value":"C","label":"The courtyard had no nearby buildings"},{"value":"D","label":"Humid conditions and blocked air movement limited the effect"}]',NULL,'{"accepted":["D"],"normalization":"choice"}','High humidity reduced evaporation and surrounding walls restricted the movement of cooler air.','Section D: the weak effect occurred during high humidity, especially where walls blocked the breeze.'),
  ('original-reading-pocket-wetlands-v1-q05','original-reading-pocket-wetlands-v1',5,'true_false_not_given','true_false_not_given','The study was carried out entirely under controlled laboratory conditions.','[{"value":"TRUE","label":"TRUE"},{"value":"FALSE","label":"FALSE"},{"value":"NOT GIVEN","label":"NOT GIVEN"}]',NULL,'{"accepted":["FALSE"],"normalization":"tfng"}','The passage explicitly says that matching outdoor sites could not create laboratory conditions.','Section B: the matching could not create laboratory conditions.'),
  ('original-reading-pocket-wetlands-v1-q06','original-reading-pocket-wetlands-v1',6,'true_false_not_given','true_false_not_given','All three wetland courtyards lowered air temperature by the same amount.','[{"value":"TRUE","label":"TRUE"},{"value":"FALSE","label":"FALSE"},{"value":"NOT GIVEN","label":"NOT GIVEN"}]',NULL,'{"accepted":["FALSE"],"normalization":"tfng"}','The effects were uneven, and one site produced only a weak result.','Section D: the air-temperature difference ranged from 0.6 to 1.1 degrees, and one wetland had a weak effect.'),
  ('original-reading-pocket-wetlands-v1-q07','original-reading-pocket-wetlands-v1',7,'true_false_not_given','true_false_not_given','Residents received the wetland maintenance schedule before the study began.','[{"value":"TRUE","label":"TRUE"},{"value":"FALSE","label":"FALSE"},{"value":"NOT GIVEN","label":"NOT GIVEN"}]',NULL,'{"accepted":["NOT GIVEN"],"normalization":"tfng"}','The passage discusses maintenance choices and later workshops but gives no information about residents receiving a schedule before the study.','No section states whether a maintenance schedule was given to residents before the study.'),
  ('original-reading-pocket-wetlands-v1-q08','original-reading-pocket-wetlands-v1',8,'true_false_not_given','true_false_not_given','Researchers treated longer visits as conclusive proof that people felt cooler.','[{"value":"TRUE","label":"TRUE"},{"value":"FALSE","label":"FALSE"},{"value":"NOT GIVEN","label":"NOT GIVEN"}]',NULL,'{"accepted":["FALSE"],"normalization":"tfng"}','They warned that seating and route changes could also explain the longer visits.','Section F: the longer dwell time was not conclusive proof of improved thermal comfort.'),
  ('original-reading-pocket-wetlands-v1-q09','original-reading-pocket-wetlands-v1',9,'true_false_not_given','true_false_not_given','The paved courtyards continued to release stored heat in the evening.','[{"value":"TRUE","label":"TRUE"},{"value":"FALSE","label":"FALSE"},{"value":"NOT GIVEN","label":"NOT GIVEN"}]',NULL,'{"accepted":["TRUE"],"normalization":"tfng"}','The statement directly matches the reported evening observation.','Section D: at 21:00, the paved courtyards continued releasing stored heat.'),
  ('original-reading-pocket-wetlands-v1-q10','original-reading-pocket-wetlands-v1',10,'sentence_completion','gap_fill','Volunteers used __________ to record the temperature of surfaces.','[]','NO MORE THAN THREE WORDS','{"accepted":["handheld infrared sensors","infrared sensors"],"normalization":"text"}','The named instruments were used along fixed routes to measure surface temperature.','Section C: volunteers followed the routes with handheld infrared sensors.'),
  ('original-reading-pocket-wetlands-v1-q11','original-reading-pocket-wetlands-v1',11,'sentence_completion','gap_fill','Raised timber walks were intended to prevent __________ around the basins.','[]','NO MORE THAN TWO WORDS','{"accepted":["soil compaction"],"normalization":"text"}','The walks protected the ground beside the wetland from being compressed by foot traffic.','Section E: raised timber walks had been installed to prevent soil compaction.'),
  ('original-reading-pocket-wetlands-v1-q12','original-reading-pocket-wetlands-v1',12,'sentence_completion','gap_fill','Maintenance teams kept some __________ to provide shelter for insects.','[]','NO MORE THAN TWO WORDS','{"accepted":["leaf litter"],"normalization":"text"}','The material was retained deliberately for habitat rather than through neglect.','Section E: maintenance teams retained some leaf litter as shelter for insects.');
