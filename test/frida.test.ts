import assert from 'node:assert/strict';
import { afterEach, before, describe, it } from 'node:test';

// Valores ficticios: estas pruebas no abren la base ni llaman a Ollama (fetch se simula).
process.env.DATABASE_URL = 'mysql://prueba:prueba@127.0.0.1:3306/frida_test';
process.env.OTP_HMAC_SECRET = 'x'.repeat(32);
process.env.FRIDA_LLM_URL = 'http://ollama.prueba:11434';
process.env.FRIDA_LLM_MODELO = 'qwen3:8b';
process.env.FRIDA_LLM_TIMEOUT_MS = '200';

type Servicio = typeof import('../src/modules/frida/frida.service');
type Esquemas = typeof import('../src/modules/frida/frida.schema');
type Entorno = typeof import('../src/config/env').env;

const fetchOriginal = globalThis.fetch;
let llamadas: { url: string; cuerpo: Record<string, unknown> }[] = [];

function simularOllama(contenido: unknown, status = 200) {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    llamadas.push({ url: String(url), cuerpo: JSON.parse(String(init?.body ?? '{}')) });
    const message = { content: typeof contenido === 'string' ? contenido : JSON.stringify(contenido) };
    return new Response(JSON.stringify({ message }), { status });
  }) as typeof fetch;
}

function simularFallaDeRed() {
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
}

function simularServidorQueNoResponde() {
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  })) as typeof fetch;
}

async function rechazaCon(promesa: Promise<unknown>, status: number) {
  await assert.rejects(promesa, (error: unknown) => {
    assert.equal((error as { status?: number }).status, status, (error as Error).message);
    return true;
  });
}

const interpretacionValida = {
  intencion: 'medicamentos', periodo: 'hoy', pendientes: false, accion: 'consultar', familiar: ' mi mamá ',
  orientacion: { categoria: 'ninguno', detalle: 'ninguno', tono: 'neutral', tema: 'ninguno', enfoque: 'normal' },
};

const pedidoRedaccion = {
  ultimoMensaje: 'Hoy fue un día pesado', historial: [], tono: 'dificil' as const, enfoque: 'normal' as const,
  pregunta: null, respuestaGuia: 'Qué día tan pesado.', recibeCuidados: false,
};

describe('Frida: esquemas, filtro de límites y respaldo sin servidor', () => {
  let frida: Servicio;
  let esquemas: Esquemas;
  let env: Entorno;

  before(async () => {
    env = (await import('../src/config/env')).env;
    frida = await import('../src/modules/frida/frida.service');
    esquemas = await import('../src/modules/frida/frida.schema');
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    env.FRIDA_LLM_URL = 'http://ollama.prueba:11434';
    env.FRIDA_LLM_TIMEOUT_MS = 200;
    llamadas = [];
  });

  describe('validación de los pedidos', () => {
    it('interpretar recorta el mensaje y completa los valores por defecto', () => {
      const pedido = esquemas.interpretarSchema.parse({ ultimoMensaje: '  ¿Qué toma mi mamá?  ' });
      assert.equal(pedido.ultimoMensaje, '¿Qué toma mi mamá?');
      assert.deepEqual(pedido.detallesCubiertos, []);
      assert.deepEqual(pedido.respuestasRecientes, []);
    });

    it('interpretar rechaza mensajes vacíos, demasiado largos o con tipos incorrectos', () => {
      assert.equal(esquemas.interpretarSchema.safeParse({ ultimoMensaje: '   ' }).success, false);
      assert.equal(esquemas.interpretarSchema.safeParse({ ultimoMensaje: 'a'.repeat(2001) }).success, false);
      assert.equal(esquemas.interpretarSchema.safeParse({ ultimoMensaje: 5 }).success, false);
      assert.equal(esquemas.interpretarSchema.safeParse({ ultimoMensaje: 'hola', respuestasRecientes: ['1', '2', '3', '4', '5'] }).success, false);
    });

    it('resumen exige entre 2 y 60 turnos', () => {
      assert.equal(esquemas.resumenSchema.safeParse({ turnos: ['uno'] }).success, false);
      assert.equal(esquemas.resumenSchema.safeParse({ turnos: ['uno', 'dos'] }).success, true);
      assert.equal(esquemas.resumenSchema.safeParse({ turnos: Array(61).fill('t') }).success, false);
    });

    it('redactar exige la guía y valida tono, enfoque e historial', () => {
      assert.equal(esquemas.redactarSchema.safeParse({ ultimoMensaje: 'hola' }).success, false);
      const pedido = esquemas.redactarSchema.parse({ ultimoMensaje: 'hola', respuestaGuia: 'Te escucho.' });
      assert.equal(pedido.tono, 'neutral');
      assert.equal(pedido.enfoque, 'normal');
      assert.equal(pedido.recibeCuidados, false);
      assert.equal(esquemas.redactarSchema.safeParse({ ultimoMensaje: 'hola', respuestaGuia: 'x', tono: 'furioso' }).success, false);
      assert.equal(esquemas.redactarSchema.safeParse({
        ultimoMensaje: 'hola', respuestaGuia: 'x', historial: Array(9).fill({ deFrida: true, texto: 'hola' }),
      }).success, false);
    });

    it('lo que devuelve el modelo solo acepta los códigos conocidos', () => {
      assert.equal(esquemas.interpretacionModeloSchema.safeParse(interpretacionValida).success, true);
      assert.equal(esquemas.interpretacionModeloSchema.safeParse({ ...interpretacionValida, intencion: 'borrarTodo' }).success, false);
      assert.equal(esquemas.resumenModeloSchema.safeParse({ seleccion: [1, 0] }).success, false);
    });
  });

  describe('interpretar y resumen con el servidor simulado', () => {
    it('envía el esquema, desactiva el razonamiento de Qwen3 y limpia el familiar', async () => {
      simularOllama(interpretacionValida);
      const resultado = await frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: '¿Qué toma mi mamá hoy?' }));
      assert.equal(resultado.intencion, 'medicamentos');
      assert.equal(resultado.familiar, 'mi mamá');
      assert.equal(llamadas[0].url, 'http://ollama.prueba:11434/api/chat');
      assert.equal(llamadas[0].cuerpo.model, 'qwen3:8b');
      assert.equal(llamadas[0].cuerpo.think, false);
      assert.equal(llamadas[0].cuerpo.stream, false);
      assert.deepEqual(llamadas[0].cuerpo.format, esquemas.esquemaInterpretacionJSON);
    });

    it('ignora un bloque <think> y convierte un familiar vacío en null', async () => {
      simularOllama(`<think>razonando</think>${JSON.stringify({ ...interpretacionValida, familiar: '  ' })}`);
      const resultado = await frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: 'hola' }));
      assert.equal(resultado.familiar, null);
    });

    it('responde 502 si el modelo no sigue el formato o el servidor devuelve error', async () => {
      simularOllama({ intencion: 'inventada' });
      await rechazaCon(frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: 'hola' })), 502);
      simularOllama('no es JSON');
      await rechazaCon(frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: 'hola' })), 502);
      simularOllama({ error: 'model not found' }, 404);
      await rechazaCon(frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: 'hola' })), 502);
    });

    it('el precalentado usa el mismo num_ctx que las consultas para que Ollama no recargue el modelo', async () => {
      simularOllama(interpretacionValida);
      await frida.precalentar();
      await frida.interpretar(esquemas.interpretarSchema.parse({ ultimoMensaje: 'hola' }));
      const [precarga, consulta] = llamadas.map((l) => l.cuerpo.options as { num_ctx?: number } | undefined);
      assert.equal(llamadas[0].url, 'http://ollama.prueba:11434/api/generate');
      assert.ok(consulta?.num_ctx);
      assert.equal(precarga?.num_ctx, consulta?.num_ctx);
    });

    it('el resumen quita duplicados y turnos que no existen, y ordena', async () => {
      simularOllama({ seleccion: [3, 1, 3, 9] });
      assert.deepEqual(await frida.seleccionarResumen(['a', 'b', 'c']), { seleccion: [1, 3] });
    });
  });

  describe('filtro de límites en redactar', () => {
    const redactarCon = (respuesta: string) => {
      simularOllama({ respuesta });
      return frida.redactar(pedidoRedaccion);
    };

    it('acepta una respuesta de escucha y normaliza los espacios', async () => {
      assert.deepEqual(
        await redactarCon('  Qué día tan pesado.\n Aquí estoy para escucharte.  '),
        { respuesta: 'Qué día tan pesado. Aquí estoy para escucharte.' },
      );
    });

    for (const [caso, respuesta] of [
      ['una cantidad con unidad', 'Puedes darle 500 mg en la noche.'],
      ['gotas', 'Prueba con 20 gotas antes de dormir.'],
      ['la palabra dosis', 'Tal vez la dosis no es la adecuada.'],
      ['un diagnóstico', 'Eso suena a un diagnóstico de depresión.'],
      ['aumentar un medicamento', 'Podrías aumentar la pastilla de la noche.'],
      ['suspender un medicamento', 'Mejor suspende el medicamento unos días.'],
      ['una indicación directa', 'Tómale la presión y dale una pastilla.'],
      ['promete guardar', 'Ya lo guardé en tu diario.'],
      ['promete guardar sin acento', 'Ya lo guarde en tu diario.'],
      ['promete avisar', 'Le avisé a tu hermana.'],
      ['promete llamar', 'Yo llamé al doctor por ti.'],
      ['promete anotar', 'Lo anoté para que no se te olvide.'],
    ] as const) {
      it(`rechaza con 502 ${caso}`, async () => {
        await rechazaCon(redactarCon(respuesta), 502);
      });
    }

    it('quita las frases que Frida ya dijo en el historial', async () => {
      simularOllama({ respuesta: 'Desde el martes, qué preocupación. Sigo aquí para escucharte.' });
      const resultado = await frida.redactar({
        ...pedidoRedaccion,
        historial: [{ deFrida: true, texto: 'Qué día tan pesado. Sigo aquí para escucharte.' }],
      });
      assert.deepEqual(resultado, { respuesta: 'Desde el martes, qué preocupación.' });
    });

    it('conserva la respuesta si toda ella ya se había dicho', async () => {
      simularOllama({ respuesta: 'Sigo aquí para escucharte.' });
      const resultado = await frida.redactar({
        ...pedidoRedaccion, historial: [{ deFrida: true, texto: 'Sigo aquí para escucharte.' }],
      });
      assert.deepEqual(resultado, { respuesta: 'Sigo aquí para escucharte.' });
    });

    it('sin pregunta sugerida quita las preguntas, y con pregunta sugerida las conserva', async () => {
      const respuesta = 'Qué bonito momento. Me da gusto por ustedes. ¿Qué más hicieron hoy?';
      simularOllama({ respuesta });
      assert.deepEqual(await frida.redactar(pedidoRedaccion), { respuesta: 'Qué bonito momento. Me da gusto por ustedes.' });
      simularOllama({ respuesta });
      assert.deepEqual(await frida.redactar({ ...pedidoRedaccion, pregunta: '¿Qué más hicieron?' }), { respuesta });
    });

    it('conserva una respuesta que solo es pregunta', async () => {
      simularOllama({ respuesta: '¿Cómo te sientes?' });
      assert.deepEqual(await frida.redactar(pedidoRedaccion), { respuesta: '¿Cómo te sientes?' });
    });

    it('rechaza respuestas de más de 80 palabras', async () => {
      await rechazaCon(redactarCon(Array(81).fill('palabra').join(' ')), 502);
    });

    it('no confunde palabras comunes con promesas o dosis', async () => {
      for (const respuesta of [
        'Se nota que lo cuidas con mucho cariño.',
        'Qué bueno que se quedó dormida tranquila después de sus pastillas.',
        'Guardar todo eso adentro cansa; aquí te escucho.',
      ]) {
        assert.deepEqual(await redactarCon(respuesta), { respuesta });
      }
    });
  });

  describe('respaldo cuando no hay servidor de IA', () => {
    const pedidoInterpretar = { ultimoMensaje: 'hola', detallesCubiertos: [], respuestasRecientes: [] };

    it('con FRIDA_LLM_URL vacío responde 503 sin llamar a la red', async () => {
      env.FRIDA_LLM_URL = undefined;
      simularOllama(interpretacionValida);
      assert.equal(frida.servidorConfigurado(), false);
      await rechazaCon(frida.interpretar(pedidoInterpretar), 503);
      await rechazaCon(frida.redactar(pedidoRedaccion), 503);
      await rechazaCon(frida.seleccionarResumen(['a', 'b']), 503);
      assert.equal(llamadas.length, 0);
    });

    it('si el servidor rechaza la conexión responde 503', async () => {
      simularFallaDeRed();
      await rechazaCon(frida.interpretar(pedidoInterpretar), 503);
      await rechazaCon(frida.redactar(pedidoRedaccion), 503);
    });

    it('si el servidor no contesta a tiempo responde 503 al vencer FRIDA_LLM_TIMEOUT_MS', async () => {
      simularServidorQueNoResponde();
      env.FRIDA_LLM_TIMEOUT_MS = 100;
      const inicio = performance.now();
      await rechazaCon(frida.interpretar(pedidoInterpretar), 503);
      await rechazaCon(frida.redactar(pedidoRedaccion), 503);
      assert.ok(performance.now() - inicio < 2000);
    });
  });
});
