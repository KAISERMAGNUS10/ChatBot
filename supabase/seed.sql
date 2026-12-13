-- Datos ficticios de ejemplo. Se puede ejecutar varias veces: no duplica nada
-- y solo toca las dos conversaciones de abajo.

insert into public.conversations (id)
values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222')
on conflict (id) do nothing;

-- Los mensajes solo se insertan si la conversación aún no tiene ninguno.
insert into public.messages (conversation_id, role, content)
select v.conversation_id, v.role, v.content
from (
  values
    (1, '11111111-1111-4111-8111-111111111111'::uuid, 'user', '¿Qué es una API?'),
    (2, '11111111-1111-4111-8111-111111111111'::uuid, 'assistant', 'Una API es una forma de que dos programas se comuniquen. Por ejemplo, una app del tiempo pide datos a un servidor y este responde con la previsión.'),
    (3, '11111111-1111-4111-8111-111111111111'::uuid, 'user', '¿Y un ejemplo más sencillo?'),
    (4, '11111111-1111-4111-8111-111111111111'::uuid, 'assistant', 'Piensa en un camarero: tú pides, el camarero lleva el pedido a la cocina y te trae el plato. El camarero es la API.'),
    (5, '22222222-2222-4222-8222-222222222222'::uuid, 'user', 'Dame ideas para organizar mi semana'),
    (6, '22222222-2222-4222-8222-222222222222'::uuid, 'assistant', 'Puedes reservar un bloque fijo cada domingo para planificar, repartir las tareas grandes en pasos pequeños y dejar un día con menos compromisos.'),
    (7, '22222222-2222-4222-8222-222222222222'::uuid, 'user', 'Gracias, me gusta lo del bloque del domingo'),
    (8, '22222222-2222-4222-8222-222222222222'::uuid, 'assistant', 'Me alegra que te sirva. Empieza con media hora y ajústalo según cómo te vaya.')
) as v(n, conversation_id, role, content)
where not exists (
  select 1 from public.messages m where m.conversation_id = v.conversation_id
)
order by v.n;
