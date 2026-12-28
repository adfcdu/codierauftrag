/**
 * GET /api/config — the validated instance subset as typed JSON,
 * built ONCE at boot: a frozen string, identical bytes per request.
 */

import type { ParsedConfig } from '../config/parseConfig.js';

export interface PublicConfig {
  kreisVerband: string;
  logoText: string;
  kvWebUrl: string;
  ortInitial: string;
  datenschutzUrl: string;
  zeigeAkku: boolean;
  zeigeCarbonRahmen: boolean;
  codierNadelmarkierung: boolean;
  codierGravurmarkierung: boolean;
  codierKlebecodierung: boolean;
  zeigeEmail: boolean;
  emailAdresse: string;
  zeigeFehlerEmail: boolean;
  fehlerEmailAdresse: string;
  zeigeTelefon: boolean;
  telefonNummer: string;
  zeigePreise: boolean;
  preisMitglied: number;
  preisNichtMitglied: number;
  preisAnhaengerMitglied: number;
  preisAnhaengerNichtMitglied: number;
  aufpreisAkkuMitglied: number;
  aufpreisAkkuNichtMitglied: number;
  etikettenAnzahl: number;
  zeigeUmsatzsteuer: boolean;
  umsatzsteuerProzent: number;
  zeigeBarzahlung: boolean;
  zeigeKartenzahlung: boolean;
  zeigeEigentumsnachweis: boolean;
  pdfNurEineSeite: boolean;
  zeigeCodierungBuchen: boolean;
  codierungBuchenUrl: string;
  zeigeCodierungInfo: boolean;
  codierungInfoUrl: string;
  banner1Text: string;
  banner2Text: string;
  banner3Text: string;
  banner1Url: string;
  banner2Url: string;
  banner3Url: string;
  barcodeTyp: 'code128' | 'code39' | 'code39ext' | 'qr';
  includeBarcodeCheck: boolean;
  umlauteImBarcode: boolean;
  inklusiveJahr: boolean;
  zeitzone: string;
  version: string;
}

export function buildPublicConfig(config: ParsedConfig, version: string): PublicConfig {
  return {
    kreisVerband: config.kreisVerband,
    logoText: config.logoText,
    kvWebUrl: config.kvWebUrl,
    ortInitial: config.ortInitial,
    datenschutzUrl: config.datenschutzUrl,
    zeigeAkku: config.zeigeAkku,
    zeigeCarbonRahmen: config.zeigeCarbonRahmen,
    codierNadelmarkierung: config.codierNadelmarkierung,
    codierGravurmarkierung: config.codierGravurmarkierung,
    codierKlebecodierung: config.codierKlebecodierung,
    zeigeEmail: config.zeigeEmail,
    emailAdresse: config.emailAdresse,
    zeigeFehlerEmail: config.zeigeFehlerEmail,
    fehlerEmailAdresse: config.fehlerEmailAdresse,
    zeigeTelefon: config.zeigeTelefon,
    telefonNummer: config.telefonNummer,
    zeigePreise: config.zeigePreise,
    preisMitglied: config.preisMitglied,
    preisNichtMitglied: config.preisNichtMitglied,
    preisAnhaengerMitglied: config.preisAnhaengerMitglied,
    preisAnhaengerNichtMitglied: config.preisAnhaengerNichtMitglied,
    aufpreisAkkuMitglied: config.aufpreisAkkuMitglied,
    aufpreisAkkuNichtMitglied: config.aufpreisAkkuNichtMitglied,
    etikettenAnzahl: config.etikettenAnzahl,
    zeigeUmsatzsteuer: config.zeigeUmsatzsteuer,
    umsatzsteuerProzent: config.umsatzsteuerProzent,
    zeigeBarzahlung: config.zeigeBarzahlung,
    zeigeKartenzahlung: config.zeigeKartenzahlung,
    zeigeEigentumsnachweis: config.zeigeEigentumsnachweis,
    pdfNurEineSeite: config.pdfNurEineSeite,
    zeigeCodierungBuchen: config.zeigeCodierungBuchen,
    codierungBuchenUrl: config.codierungBuchenUrl,
    zeigeCodierungInfo: config.zeigeCodierungInfo,
    codierungInfoUrl: config.codierungInfoUrl,
    banner1Text: config.banner1Text,
    banner2Text: config.banner2Text,
    banner3Text: config.banner3Text,
    banner1Url: config.banner1Url,
    banner2Url: config.banner2Url,
    banner3Url: config.banner3Url,
    barcodeTyp: config.barcodeTyp,
    includeBarcodeCheck: config.includeBarcodeCheck,
    umlauteImBarcode: config.umlauteImBarcode,
    inklusiveJahr: config.inklusiveJahr,
    zeitzone: config.zeitzone,
    version,
  };
}
