import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir:'./src/frontend/tests/ui',
  testMatch:'**/*.spec.mjs',
  fullyParallel:true,
  workers:2,
  timeout:30000,
  expect:{timeout:5000},
  forbidOnly:Boolean(process.env.CI),
  retries:0,
  reporter:[['list'],['html',{open:'never',outputFolder:'test-artifacts/ui/report'}],['json',{outputFile:'test-artifacts/ui/results/results.json'}]],
  outputDir:'test-artifacts/ui/results',
  use:{
    baseURL:'http://127.0.0.1:1430',
    viewport:{width:1280,height:1000},
    locale:'de-DE',timezoneId:'Europe/Berlin',deviceScaleFactor:1,reducedMotion:'reduce',
    screenshot:'only-on-failure',trace:'retain-on-failure',
    launchOptions:{args:process.platform==='linux'?['--no-sandbox']:[]},
  },
  projects:[{name:'dark',use:{colorScheme:'dark'}},{name:'light',use:{colorScheme:'light'}}],
  webServer:{
    command:'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 1430 --strictPort',
    url:'http://127.0.0.1:1430',reuseExistingServer:false,timeout:60000,
  },
});
