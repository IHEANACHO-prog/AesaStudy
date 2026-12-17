-- AESAStudy post-import verification
-- Run QUERY 1 and QUERY 2 separately in the Supabase SQL Editor.

-- QUERY 1: Verify that each course has the expected content attached.
-- Expected for every course: 7 topics, 7 lecture-note records,
-- 21 media records, 100 practice questions and 100 answer-key records.
-- Option counts vary by course; the grand total should be 3,378.
select
  c.code as course_code,
  c.title as course_title,
  (select count(*) from public.topics t where t.course_id = c.id) as topics,
  (select count(*) from public.lecture_notes ln
     join public.topics t on t.id = ln.topic_id
     where t.course_id = c.id) as lecture_notes,
  (select count(*) from public.media_resources mr
     join public.topics t on t.id = mr.topic_id
     where t.course_id = c.id) as media_resources,
  (select count(*) from public.practice_questions pq where pq.course_id = c.id) as practice_questions,
  (select count(*) from public.practice_options po
     join public.practice_questions pq on pq.id = po.question_id
     where pq.course_id = c.id) as practice_options,
  (select count(*) from public.practice_answer_keys pak
     join public.practice_questions pq on pq.id = pak.question_id
     where pq.course_id = c.id) as answer_keys,
  case
    when (select count(*) from public.topics t where t.course_id = c.id) = 7
     and (select count(*) from public.lecture_notes ln join public.topics t on t.id = ln.topic_id where t.course_id = c.id) = 7
     and (select count(*) from public.media_resources mr join public.topics t on t.id = mr.topic_id where t.course_id = c.id) = 21
     and (select count(*) from public.practice_questions pq where pq.course_id = c.id) = 100
     and (select count(*) from public.practice_answer_keys pak join public.practice_questions pq on pq.id = pak.question_id where pq.course_id = c.id) = 100
    then 'OK' else 'CHECK' end as relationship_status
from public.courses c
order by c.code;

-- QUERY 2: Verify global totals and important cross-table links.
-- Expected imported dataset totals are 5,754 records across the 13 datasets.
select 'departments' as check_name, count(*)::bigint as actual, 1::bigint as expected
from public.departments
union all select 'levels', count(*)::bigint, 4::bigint from public.levels
union all select 'courses', count(*)::bigint, 10::bigint from public.courses
union all select 'topics', count(*)::bigint, 70::bigint from public.topics
union all select 'lecture_notes', count(*)::bigint, 70::bigint from public.lecture_notes
union all select 'media_resources', count(*)::bigint, 210::bigint from public.media_resources
union all select 'practice_questions', count(*)::bigint, 1000::bigint from public.practice_questions
union all select 'practice_options', count(*)::bigint, 3378::bigint from public.practice_options
union all select 'practice_answer_keys', count(*)::bigint, 1000::bigint from public.practice_answer_keys
union all select 'exams', count(*)::bigint, 2::bigint from public.exams
union all select 'exam_questions', count(*)::bigint, 2::bigint from public.exam_questions
union all select 'exam_options', count(*)::bigint, 5::bigint from public.exam_options
union all select 'exam_answer_keys', count(*)::bigint, 2::bigint from public.exam_answer_keys
union all
select 'practice_answer_key_question_mismatches', count(*)::bigint, 0::bigint
from public.practice_answer_keys pak
join public.practice_options po on po.id = pak.option_id
where po.question_id <> pak.question_id
union all
select 'exam_answer_key_question_mismatches', count(*)::bigint, 0::bigint
from public.exam_answer_keys eak
join public.exam_options eo on eo.id = eak.option_id
where eo.question_id <> eak.question_id
union all
select 'practice_questions_without_answer_key', count(*)::bigint, 0::bigint
from public.practice_questions pq
where not exists (
  select 1 from public.practice_answer_keys pak where pak.question_id = pq.id
)
order by check_name;
