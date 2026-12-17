-- Run after the academic content importer completes.
select 'departments' as dataset, count(*)::bigint as records from public.departments
union all select 'levels', count(*) from public.levels
union all select 'courses', count(*) from public.courses
union all select 'topics', count(*) from public.topics
union all select 'lecture_notes', count(*) from public.lecture_notes
union all select 'media_resources', count(*) from public.media_resources
union all select 'practice_questions', count(*) from public.practice_questions
union all select 'practice_options', count(*) from public.practice_options
union all select 'practice_answer_keys', count(*) from public.practice_answer_keys
union all select 'exams', count(*) from public.exams
union all select 'exam_questions', count(*) from public.exam_questions
union all select 'exam_options', count(*) from public.exam_options
union all select 'exam_answer_keys', count(*) from public.exam_answer_keys
order by dataset;
