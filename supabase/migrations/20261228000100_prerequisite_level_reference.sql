-- The level each correlativa asks for, on a database that was already seeded.
--
-- `20261224000100_prerequisite_level` added `requires` and filled existing rows from
-- `kind`, which is only a guess: 74 of the 186 published rows say otherwise in their
-- plan. `seed.sql` carries the real level but inserts `on conflict do nothing`, so
-- seeding again never corrects a row that is there. Left alone, a hosted Campus would
-- offer a subject to somebody who has only the cursada of one it needs aprobada.
--
-- The ids and levels are the ones in `seed.sql`; `tests/unit/prerequisite-level.test.ts`
-- holds both files together. On an empty database this touches no rows.

update public.prerequisites
   set requires = 'passed'
 where id in (
  '6f2810df-8e5b-5e89-8976-6186a2dd00e0',
  '1512db1e-c534-5f58-9a68-c393c8965573',
  'cfd281aa-749c-52fa-a742-32340d2a05ab',
  '40995b79-c07f-5eb3-a18a-2b6480db14bb',
  '44a1a929-311e-5d8f-a251-73ef75a43f7c',
  '85bd44f8-0c9f-5951-ba39-47fcc393da66',
  '8b663b64-51cd-5137-8313-ab6aad3882e5',
  '8b6b960b-15fc-5969-be95-23e67e1569b6',
  'c7aeebe0-2761-5014-817b-43d19b70fe2c',
  '81abbadb-cc9a-5451-bafb-1663dcfaf4fb',
  'd2e3403e-2bd7-50a3-8afd-ad1f1098f44c',
  'b7ba3abf-119e-5669-9471-7b60df1d2889',
  '0ebcb2e6-94b5-582d-8314-720013c8d4da',
  '29a867e5-bc73-5cff-8513-2b4e9e50937e',
  '94b8de32-52c7-5c33-bb35-50b36298b15c',
  '092898b5-094b-598c-8099-11a279572dbf',
  '0127370a-e001-541f-a6f5-9d2feec66ca9',
  '4f9e60a9-680d-5b17-8d64-e0a8683a880d',
  'a75ad17f-993a-5207-a726-5defa943adb5',
  '1bfc85ef-ae43-5876-ba09-d44da401dc30',
  '26a835cd-0e45-5a93-a669-67b59f51c425',
  '0f888146-a9d9-527a-a662-49dc84bbefa2',
  '6c155be7-84a9-52bb-b0e6-d953386eb507',
  '92f668d9-5434-597b-9f0d-44ed2f1cc46d',
  'f8ed234e-5e74-5700-83a4-0a5f60979ea8',
  'd3c8a5c3-83d2-518d-abd3-b9ae92b02b07',
  'eaa0feeb-4a32-54fa-bcbf-471eaf8ead85',
  '1e96e219-05da-50c1-afe8-5d4e761ba6b9',
  'f3dce5ef-aed0-544a-a886-63721b751bd8',
  'eca1c552-f785-515c-81a6-0b8ae36f6cc4',
  'b8144d2e-0631-5431-b561-64051f2a91fd',
  '2db7afe4-4d91-55e5-bad4-827be5f76f99'
 );

update public.prerequisites
   set requires = 'regularized'
 where id in (
  '7850b5ac-1003-521b-ae0f-c68edbca36f4',
  'e9eba0b5-d634-56b0-9ec2-4cd7774ccb19',
  '9df72dbe-4795-5ab5-a462-1864126ccd8c',
  '3d54133a-a317-5ab0-93fa-0b1b5f55923d',
  'e45e3741-2a17-5524-8a3e-a5866ae99586',
  '5b03f753-bb2b-5b68-b421-514696f4f287',
  '97e87302-1afb-5546-bbad-b57427f84fd2',
  '49c5b463-9f83-5fee-bec9-a4900bccf11e',
  '09123894-b791-5ed0-84c1-4be4cf0a6680',
  'c4335fee-1155-55a4-a359-dc7fa50f3370',
  '5b53f15f-e556-5439-b949-d58d69f85e16',
  'c54a3f1e-66e0-5f2d-8c55-f8243444c6d1',
  '510b443b-6064-5f47-9a89-df595c651aa4',
  '0aaa2c4b-0c05-58cf-8b79-35132be4102a',
  'f0421fbd-92ea-5d50-b2a4-07e23b6a0f0d',
  '734fcf91-386d-5a54-94c0-090ecf6b8a58',
  'd49510b6-ac68-52bd-aba9-4924137eb06f',
  '79daa610-c789-5d8e-941f-a3ca0f84582a',
  'dfb5cc94-4b5e-5943-b9ee-bdebb2bedf7c',
  '91f2276c-b9da-5a90-86f7-9cb8883600ff',
  'a4643f83-7c39-5117-a7fe-c0764c1b05a3',
  'e2fcf597-e509-58ce-9753-30f1114ea358',
  '50129c0a-623f-57ad-9da5-013ee9b311fd',
  '2098285b-2ef2-50ae-bc56-afd2fc728747',
  '71b738df-9eba-5a09-9d4d-e52998272973',
  'f80ccdd3-1ea9-5d93-87d9-d0509b43e5d2',
  '3cb8d015-fc3a-52fb-a001-3ee34d83f722',
  '178a9509-10ff-5512-8002-29110738f522',
  '31aebc4e-a9c3-5e85-8136-5287c44db831',
  '485cb3bb-5097-5975-a325-5eea650487fa',
  'a2662ea8-16bd-5386-b3d5-f4eca747679e',
  'e3e6b662-4da7-5bab-999f-cf3934295f6a',
  '92d22d2b-9b2a-52bf-8522-f827a05819fc',
  '61edd85f-9ee3-54aa-b6ed-c87aaa7fb181',
  '59129d3f-5a56-5d18-8320-4b4e10f4ed6e',
  'b26de841-aa14-5751-bd10-3981f3a00d94',
  '03ad4a12-9157-5160-b97a-d0509d7545c4',
  'a43298d9-999c-57f0-ab6e-d4f91fdbceb3',
  '90c7a055-0f0a-5490-ac5e-5b6667bafc80',
  '2fbbbe8a-8007-59ac-91d5-18c2d85d15d7',
  '414fc226-1ff8-5e13-9300-f3bb2e7b620b',
  'ad6b6c9c-ca1d-55d1-85be-e83e4f49f98f'
 );
