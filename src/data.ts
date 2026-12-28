import type {ServiceName} from './desktop';
export type Message={id:number;service:ServiceName;sender:string;subject:string;body:string;time:string;unread:boolean;star:boolean;space:string};
export const communication:ServiceName[]=['Telegram','Gmail','Discord','WhatsApp','VK','Яндекс Почта'];
export const media:ServiceName[]=['Spotify','Яндекс Музыка'];
export const utilities:ServiceName[]=['Яндекс'];
export const services:ServiceName[]=[...communication,...media,...utilities];
export const urls:Record<ServiceName,string>={Telegram:'https://web.telegram.org/',Gmail:'https://mail.google.com/',Discord:'https://discord.com/app',WhatsApp:'https://web.whatsapp.com/',VK:'https://vk.com/im','Яндекс Почта':'https://mail.yandex.ru/',Spotify:'https://open.spotify.com/','Яндекс Музыка':'https://music.yandex.ru/','Яндекс':'https://ya.ru/'};

export const seed:Message[]=[
{id:1,service:'Telegram',sender:'Александр Морозов',subject:'По поводу дизайна Void Hub',body:'Привет! Посмотрел новый концепт Nebula. Очень нравится палитра и идея единого пространства. Давай обсудим следующий этап завтра.',time:'14:42',unread:true,star:true,space:'Личное'},
{id:2,service:'Gmail',sender:'GitHub',subject:'VoidHub — обновление репозитория',body:'В вашем репозитории появились новые обновления. Проверьте последние изменения в проекте.',time:'14:28',unread:true,star:false,space:'Работа'},
{id:3,service:'Discord',sender:'#development',subject:'Новое упоминание в development',body:'@yashma, подготовили список предложений по интерфейсу. Посмотри, когда будет время.',time:'13:56',unread:true,star:false,space:'Работа'},
{id:4,service:'WhatsApp',sender:'Семейный чат',subject:'Увидимся вечером?',body:'Давайте встретимся сегодня вечером. Кто во сколько сможет?',time:'13:30',unread:true,star:false,space:'Личное'},
{id:5,service:'Telegram',sender:'Дмитрий',subject:'Новые референсы',body:'Отправляю подборку визуальных референсов для следующего обновления.',time:'12:45',unread:true,star:false,space:'Работа'},
{id:6,service:'Gmail',sender:'Studio Newsletter',subject:'Design notes: December edition',body:'В этом выпуске — интересные подходы к минималистичным интерфейсам и дизайн-системам.',time:'11:19',unread:false,star:true,space:'Личное'},
{id:7,service:'Discord',sender:'Артём',subject:'Созвон по проекту',body:'Предлагаю созвониться завтра после обеда и обсудить архитектуру.',time:'10:36',unread:true,star:false,space:'Работа'},
{id:8,service:'WhatsApp',sender:'Анна',subject:'Спасибо!',body:'Спасибо за помощь, всё получилось.',time:'09:15',unread:false,star:false,space:'Личное'},
{id:9,service:'VK',sender:'Демо-сообщество',subject:'Новости сообщества',body:'Пример уведомления ВКонтакте.',time:'08:54',unread:true,star:false,space:'Личное'},
{id:10,service:'Яндекс Почта',sender:'Демо-почта',subject:'Планы на неделю',body:'Пример письма без подключения аккаунта.',time:'08:30',unread:true,star:false,space:'Работа'}];
