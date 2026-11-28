# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Expo SDK 58

El proyecto usa Expo SDK 58 (~58.0.21), React Native 0.88.0 y React 19.3.0.
Requiere Node.js 22.13+ (rama 22), 24.3+ (rama 24) o 26+.
Verificado con Node.js 24.13.0.

```bash
npm install
npx expo start --clear
```

Usar Expo Go compatible con SDK 58. Si se usa una development build,
volver a compilarla después de actualizar el SDK.
La grabación de voz usa `expo-audio` en lugar de `expo-av`.

Validación de la actualización: Expo Doctor 20/20, dependencias compatibles,
TypeScript sin errores, 21 pruebas de servicios aprobadas y bundle Android
exportado con Hermes. Se adaptaron los manejadores de cierre de los modales
de frases y contactos a los tipos de eventos de React Native 0.88.
Pendiente: probar cámara, micrófono y navegación en un dispositivo real.

El linter sigue detectando 7 errores y 5 advertencias en código existente.
Los 7 errores de React Compiler también se reproducen sobre el código anterior
a esta actualización; requieren una revisión independiente.
