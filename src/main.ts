import { env } from './config/env';
import { crearApp } from './app';
import { precalentar } from './modules/frida/frida.service';

const app = crearApp();

app.listen(env.PORT, () => {
  console.log(`CruzContigo API escuchando en http://localhost:${env.PORT}`);
  void precalentar();
});
